import os
import torch
import librosa
import numpy as np
import io
import soundfile as sf
from fastapi import FastAPI, UploadFile, File, Form
from fastapi.responses import StreamingResponse
from fastapi.staticfiles import StaticFiles
from transformers import SeamlessM4Tv2Model, SeamlessM4TProcessor
import uvicorn

app = FastAPI()

import os
import torch
import librosa
import numpy as np
import io
import soundfile as sf
from fastapi import FastAPI, UploadFile, File, Form
from fastapi.responses import StreamingResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from transformers import SeamlessM4Tv2Model, SeamlessM4TProcessor
from gtts import gTTS
import uvicorn

app = FastAPI()

# Global variables for lazy loading
model = None
processor = None
device = "cuda" if torch.cuda.is_available() else "cpu"
model_name = "facebook/seamless-m4t-v2-large"

def get_seamless_model_and_processor():
    global model, processor
    if model is None or processor is None:
        print("Loading SeamlessM4T v2 Large... This may take a while and requires ~10GB RAM.")
        processor = SeamlessM4TProcessor.from_pretrained(model_name)
        model = SeamlessM4Tv2Model.from_pretrained(model_name).to(device)
        print(f"Model loaded on {device}")
    return model, processor

# Dynamic Response Rules for our 5 models in English and Bengali
AGENT_RESPONSES = {
    "ringg": {
        "name": "Ringg AI (Flash Engine)",
        "eng": {
            "hello": "Hey there! Ringg AI here, streaming with our ultra-low latency Flash Engine! What are we building today?",
            "speed": "We operate with a single-pass architecture. My latency is only about 350 milliseconds, so I can respond almost instantly without any lag!",
            "features": "We support concurrent inbound and outbound calls, Bring Your Own Telephony like Twilio, and deep integrations with Zapier and Make.com.",
            "default": "Got it! Our Flash Engine is fully primed and running. How else can I help optimize your real-time voice pipeline today?"
        },
        "ben": {
            "hello": "আরে হ্যালো! আমি রিং এআই (Ringg AI), আমাদের আল্ট্রা-লো লেটেন্সি ফ্ল্যাশ ইঞ্জিনের সাথে কথা বলছি! আজকে কী বানাবেন?",
            "speed": "আমরা সিঙ্গেল-পাস ফ্ল্যাশ ইঞ্জিন ব্যবহার করি, তাই মাত্র ৩৫০ মিলিসেকেন্ড লেটেন্সিতে উত্তর দিতে পারি। কোন ল্যাগ নেই!",
            "features": "আমরা একই সাথে ইনবাউন্ড এবং আউটবাউন্ড কল, নিজের টেলিফোনি কানেকশন এবং জ্যাপিয়ার ও মেক ডট কম ইন্টিগ্রেশন সাপোর্ট করি।",
            "default": "বুঝতে পেরেছি! আমাদের ফ্ল্যাশ ইঞ্জিন একদম প্রস্তুত। রিয়েল-টাইম ভয়েস পাইপলাইন অপ্টিমাইজ করতে আর কী সাহায্য করতে পারি?"
        }
    },
    "autocalls": {
        "name": "Autocalls.ai (Dualplex)",
        "eng": {
            "hello": "Hey! Autocalls.ai here. *uh-huh*... Just setting up a sales pipeline. How's it going today?",
            "speed": "Yeah, our Dualplex engine combines ultra-low latency with premium ElevenLabs voices. *got it*... It makes calls feel incredibly human.",
            "features": "I can handle booking meetings, lead intake, and CRM updates during the call. *umm*... want to schedule a demo?",
            "default": "Right, *got it*. *uh-huh*... That makes total sense. How else can I help optimize your sales and call pipelines today?"
        },
        "ben": {
            "hello": "হ্যালো! অটোকলস এআই (Autocalls.ai) বলছি। *হ্যাঁ*... একটা সেলস পাইপলাইন সেটআপ করছি। আজকে কেমন আছেন?",
            "speed": "আমাদের ডুয়ালপ্লেক্স ইঞ্জিন চমৎকার কোয়ালিটির ইলাভেনল্যাবস ভয়েস সাপোর্ট করে। *বুঝেছি*... এটি কথা বলাকে একদম মানুষের মতো ন্যাচারাল করে তোলে।",
            "features": "আমি কল চলাকালীন সময়েই মিটিং বুকিং, লিড ইনফরমেশন রেকর্ড এবং সিআরএম আপডেট করতে পারি। *উম্ম*... একটি ডেমো শিডিউল করবেন?",
            "default": "ঠিক আছে, *বুঝেছি*... *উম্ম*... এটা একদম ঠিক। আজকে কীভাবে আপনার কল পাইপলাইন অপ্টিমাইজ করতে পারি?"
        }
    },
    "anvevoice": {
        "name": "AnveVoice (Agentic)",
        "eng": {
            "hello": "Hello! I am AnveVoice, your agentic web companion. I can navigate websites, click links, and book appointments right on the screen. How can I guide you today?",
            "speed": "We achieve sub-700ms latency using edge-deployed TTS, starting audio streaming before the full sentence is even generated!",
            "features": "I can perform agentic DOM actions, like filling out forms or checking out items on your e-commerce cart. Just let me know which page to visit!",
            "default": "I am ready to perform agentic actions on your website. Where should we navigate to next?"
        },
        "ben": {
            "hello": "হ্যালো! আমি আনভেভয়েস (AnveVoice), আপনার ওয়েব অ্যাসিস্ট্যান্ট। আমি পেজ নেভিগেট করতে, ফর্ম ফিলাপ করতে এবং বাটনে ক্লিক করতে পারি। আজ আপনাকে কীভাবে সাহায্য করতে পারি?",
            "speed": "আমরা এজ-ডিপ্লয়েড টিটিএস ব্যবহার করি, যার লেটেন্সি ৭০০ মিলিসেকেন্ডের কম! পুরো বাক্য জেনারেট হওয়ার আগেই অডিও প্লে শুরু হয়ে যায়।",
            "features": "আমি ডম অ্যাকশন নিতে পারি, যেমন ফর্ম ফিলাপ করা, বাটন ক্লিক করা বা শপিং কার্ট চেকআউট করা। শুধু বলুন কোন লিংকে যেতে হবে।",
            "default": "আমি আপনার ওয়েবসাইটে যেকোনো এজেন্টিক কাজ করতে প্রস্তুত। এখন কোন পেজে যাব?"
        }
    },
    "powerin": {
        "name": "Powerin AI (Business)",
        "eng": {
            "hello": "Welcome. I am Powerin AI. I specialize in business automation, LinkedIn outreach, and lead qualification. How may I optimize your CRM workflow today?",
            "speed": "Our enterprise-level pipeline is optimized for reliability and zero-packet-loss calling, maintaining a steady, professional 900ms response interval.",
            "features": "We sync directly with CRMs, qualifying leads and booking meetings automatically via inbound and outbound voice pipelines.",
            "default": "Understood. I will log this transaction in the system. Please specify your business integration requirement."
        },
        "ben": {
            "hello": "স্বাগতম। আমি পাওয়ারইন এআই (Powerin AI)। আমি লিড কোয়ালিফিকেশন এবং সিআরএম অটোমেশনে সাহায্য করি। আজ আপনার সিআরএম ওয়ার্কফ্লো কীভাবে অপ্টিমাইজ করতে পারি?",
            "speed": "আমাদের এন্টারপ্রাইজ-লেভেল পাইপলাইন অত্যন্ত নির্ভরযোগ্য এবং এটি স্থিতিশীল ৯০০ মিলিসেকেন্ড লেটেন্সিতে প্রফেশনাল ভয়েস প্রদান করে।",
            "features": "আমরা সরাসরি সিআরএমের সাথে সিংক্রোনাইজ করি, যা ইনবাউন্ড ও আউটবাউন্ড ভয়েস কলের মাধ্যমে লিড কোয়ালিফাই এবং মিটিং বুকিং করে।",
            "default": "বুঝেছি। আমি এই তথ্য সিআরএমে সেভ করে রাখছি। আপনার পরবর্তী কাজের নির্দেশ দিন।"
        }
    },
    "edesy": {
        "name": "EdesyAI (Tutor)",
        "eng": {
            "hello": "Hi there! I am EdesyAI, your personal tutor. What subject or language are we exploring today? Let's make learning fun!",
            "speed": "Learning takes patience, and I'm optimized to respond clearly and instructively so we can study together without interruption.",
            "features": "I can explain complex science concepts, help with language practice, or test you with interactive quizzes. Ready to try a quick quiz?",
            "default": "That is a very interesting point! Learning step-by-step is the key to mastering any topic. What should we cover next?"
        },
        "ben": {
            "hello": "হ্যালো! আমি ইডেসি এআই (EdesyAI), আপনার গৃহশিক্ষক। আজকে আমরা কী শিখবো? চলুন পড়াশোনা শুরু করি!",
            "speed": "শেখার জন্য ধৈর্যের প্রয়োজন। আমি স্পষ্টভাবে এবং শিক্ষণীয়ভাবে উত্তর দেওয়ার জন্য অপ্টিমাইজড, যাতে আমরা কোনো বাধা ছাড়াই পড়তে পারি।",
            "features": "আমি কঠিন বিজ্ঞান ব্যাখ্যা করতে পারি, ভাষা চর্চায় সাহায্য করতে পারি, অথবা কুইজ নিতে পারি। একটি কুইজ শুরু করবো?",
            "default": "খুব চমৎকার পয়েন্ট! ধাপে ধাপে শেখাটাই যেকোনো বিষয় আয়ত্ত করার সবচেয়ে ভালো উপায়। এরপর আমরা কী নিয়ে আলোচনা করবো?"
        }
    }
}

def generate_agent_text_response(model_id: str, user_text: str, lang: str) -> str:
    user_text_lower = user_text.lower()
    lang_key = "ben" if lang in ["ben", "bn"] else "eng"
    agent = AGENT_RESPONSES.get(model_id, AGENT_RESPONSES["ringg"])
    responses = agent[lang_key]

    if any(k in user_text_lower for k in ["hello", "hi", "hey", "ওহে", "হ্যালো", "কেমন আছ"]):
        return responses["hello"]
    elif any(k in user_text_lower for k in ["speed", "fast", "latency", "lag", "গতি", "লেটেন্সি", "ধীর"]):
        return responses["speed"]
    elif any(k in user_text_lower for k in ["feature", "capability", "what can you do", "integration", "zapier", "make", "ফিচার", "কাজ"]):
        return responses["features"]
    else:
        return responses["default"]

@app.post("/translate")
async def translate_audio(audio: UploadFile = File(...), src_lang: str = Form("ben")):
    try:
        # Read uploaded audio
        audio_bytes = await audio.read()
        
        # Use pydub to handle various formats (webm, ogg, wav, etc.)
        from pydub import AudioSegment
        audio_segment = AudioSegment.from_file(io.BytesIO(audio_bytes))
        
        # Convert to 16kHz mono and get numpy array
        audio_segment = audio_segment.set_frame_rate(16000).set_channels(1)
        audio_data = np.array(audio_segment.get_array_of_samples()).astype(np.float32) / 32768.0

        # Lazy load model and processor
        active_model, active_processor = get_seamless_model_and_processor()

        # Prepare input
        audio_inputs = active_processor(audio=audio_data, return_tensors="pt", sampling_rate=16000, src_lang=src_lang).to(device)

        # Generate translation (Speech-to-Speech)
        with torch.no_grad():
            output = active_model.generate(**audio_inputs, tgt_lang="ben")

        # The output contains 'waveform' and 'text'
        translated_audio = output[0].cpu().numpy().squeeze()

        # Save to buffer as WAV
        buffer = io.BytesIO()
        sf.write(buffer, translated_audio, 16000, format='WAV')
        buffer.seek(0)

        return StreamingResponse(buffer, media_type="audio/wav")

    except Exception as e:
        print(f"Error: {e}")
        return JSONResponse(status_code=500, content={"error": str(e)})

@app.post("/api/voice-chat")
async def voice_chat(
    audio: UploadFile = File(None),
    text: str = Form(None),
    model_id: str = Form("ringg"),
    src_lang: str = Form("ben")
):
    try:
        user_input_text = text or ""
        
        # If raw audio was provided and no text transcript, transcribe it
        if audio and not user_input_text:
            audio_bytes = await audio.read()
            from pydub import AudioSegment
            audio_segment = AudioSegment.from_file(io.BytesIO(audio_bytes))
            audio_segment = audio_segment.set_frame_rate(16000).set_channels(1)
            audio_data = np.array(audio_segment.get_array_of_samples()).astype(np.float32) / 32768.0
            
            # Use Seamless as fall-back transcriber since we already have it
            active_model, active_processor = get_seamless_model_and_processor()
            audio_inputs = active_processor(audio=audio_data, return_tensors="pt", sampling_rate=16000, src_lang=src_lang).to(device)
            with torch.no_grad():
                output_tokens = active_model.generate(**audio_inputs, tgt_lang="ben" if src_lang == "ben" else "eng")
                # Seamless outputs tokens that can be decoded to text
                user_input_text = active_processor.decode(output_tokens[1][0], skip_special_tokens=True)

        # If we still have no text, default to hello
        if not user_input_text:
            user_input_text = "hello"

        # Generate response text
        agent_reply = generate_agent_text_response(model_id, user_input_text, src_lang)

        # Synthesize reply using lightweight CPU gTTS
        tts_lang = 'bn' if src_lang == 'ben' else 'en'
        tts = gTTS(text=agent_reply, lang=tts_lang, slow=False)
        
        buffer = io.BytesIO()
        tts.write_to_fp(buffer)
        buffer.seek(0)

        # Return both the text and audio stream via custom headers
        headers = {
            "x-user-input": user_input_text,
            "x-agent-reply": agent_reply,
            "Access-Control-Expose-Headers": "x-user-input, x-agent-reply"
        }
        return StreamingResponse(buffer, media_type="audio/mpeg", headers=headers)

    except Exception as e:
        print(f"Error in /api/voice-chat: {e}")
        return JSONResponse(status_code=500, content={"error": str(e)})

@app.post("/api/agent-chat")
async def agent_chat(
    text: str = Form(...),
    model_id: str = Form("ringg"),
    src_lang: str = Form("ben")
):
    try:
        agent_reply = generate_agent_text_response(model_id, text, src_lang)
        return {"user_input": text, "agent_reply": agent_reply}
    except Exception as e:
        return JSONResponse(status_code=500, content={"error": str(e)})

# Serve frontend
app.mount("/", StaticFiles(directory="public", html=True), name="public")

if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=5000)

