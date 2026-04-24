"use client";

import React, { useState, useRef, useEffect } from 'react';
import { Mic, Send, Bot, Play, Square, Settings2, Code, MessageSquare, AudioLines, Settings } from 'lucide-react';

type Message = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  isAudio?: boolean;
};

type ChatMode = 'STS' | 'TTS' | 'TTT';

export default function Home() {
  const [topic, setTopic] = useState('');
  const [isSetupComplete, setIsSetupComplete] = useState(false);

  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [mode, setMode] = useState<ChatMode>('STS'); // Default to Voice-to-Voice Focus
  const [isRecording, setIsRecording] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  // Auto scroll to bottom
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading]);

  const audioRef = useRef<HTMLAudioElement | null>(null);

  const speakText = (text: string, audioBase64Chunks?: string[]) => {
    // 1. If we have high-quality audio generated from external Google TTS
    if (audioBase64Chunks && audioBase64Chunks.length > 0) {
      if (audioRef.current) {
        audioRef.current.pause();
      }

      const playQueue = async (chunks: string[]) => {
        for (const chunk of chunks) {
          await new Promise<void>((resolve) => {
            const audio = new Audio("data:audio/mp3;base64," + chunk);
            audioRef.current = audio;
            audio.onended = () => resolve();
            audio.onerror = () => resolve();
            audio.play().catch(e => {
              console.error("Audio playback failed", e);
              resolve();
            });
          });
        }
      };

      playQueue(audioBase64Chunks);
      return;
    }

    // 2. Fallback to basic window synthesis
    if (!('speechSynthesis' in window)) return;

    // Stop any current speech
    window.speechSynthesis.cancel();
    if (audioRef.current) audioRef.current.pause();

    const utterance = new SpeechSynthesisUtterance(text);
    const voices = window.speechSynthesis.getVoices();
    const preferredVoice = voices.find(v => v.name.includes('Google US English') || v.lang === 'en-US');
    if (preferredVoice) utterance.voice = preferredVoice;

    utterance.rate = 1.0;
    window.speechSynthesis.speak(utterance);
  };

  const stopSpeaking = () => {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    if (audioRef.current) {
      audioRef.current.pause();
    }
  };

  const handleStartSetup = () => {
    if (!topic.trim()) {
      setErrorMsg("Please provide a Topic to discuss.");
      return;
    }
    setErrorMsg('');
    setIsSetupComplete(true);

    // Initial greeting based on topic
    handleSendText("Hi, I'm here to discuss: " + topic + ". Let's begin.");
  };

  const handleSendText = async (textToSend: string, base64Audio?: string) => {
    if ((!textToSend.trim() && !base64Audio) || isLoading) return;

    const newUserMsg: Message = {
      id: Date.now().toString(),
      role: 'user',
      content: textToSend || "🎤 (Voice Input)",
      isAudio: !!base64Audio
    };

    setMessages(prev => [...prev, newUserMsg]);
    if (!base64Audio) setInput('');
    setIsLoading(true);

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: textToSend,
          topic,
          history: messages,
          base64Audio
        })
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to fetch response");
      }

      const botMsg: Message = {
        id: (Date.now() + 1).toString(),
        role: 'assistant',
        content: data.reply
      };

      setMessages(prev => [...prev, botMsg]);

      // Handle Output based on mode
      if (mode === 'STS' || mode === 'TTS') {
        speakText(data.reply, data.audioBase64Chunks);
      }

    } catch (err: any) {
      console.error(err);
      setErrorMsg(err.message || "Something went wrong. Please check your API key and try again.");
    } finally {
      setIsLoading(false);
    }
  };

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream, { mimeType: 'audio/webm' });
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = async () => {
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        // Stop camera/mic tracks
        stream.getTracks().forEach(track => track.stop());

        // Convert Blob to Base64
        const reader = new FileReader();
        reader.readAsDataURL(audioBlob);
        reader.onloadend = () => {
          const base64data = reader.result?.toString().split(',')[1];
          if (base64data) {
            handleSendText('', base64data);
          }
        };
      };

      mediaRecorder.start();
      setIsRecording(true);
      // Stop any bot speaking when user starts recording
      stopSpeaking();
    } catch (err) {
      console.error("Microphone error:", err);
      setErrorMsg("Microphone access denied or not available.");
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
    }
  };

  return (
    <main>
      <h1>AiView.OS</h1>
      <p className="subtitle">Gemini 3.1 Flash-Lite Multimodal Discussion System</p>

      {errorMsg && (
        <div className="api-key-banner">
          {errorMsg}
          <button style={{ marginLeft: '10px', background: 'transparent', border: 'none', color: 'white', cursor: 'pointer', fontWeight: 'bold' }} onClick={() => setErrorMsg('')}>×</button>
        </div>
      )}

      {/* SETUP SCREEN */}
      {!isSetupComplete && (
        <div className="setup-overlay">
          <div className="setup-card">
            <h2 className="setup-title">Initialize Discussion</h2>
            <p className="setup-desc">Specify the topic you want to discuss with the AI. It can be an interview, a chat about space, or anything you prefer.</p>

            <div className="setup-form">
              <input
                type="text"
                className="input-field"
                placeholder="Topic (e.g. History of Rome, Frontend React, etc.)"
                value={topic}
                onChange={e => setTopic(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') handleStartSetup() }}
              />
              <button type="button" onClick={handleStartSetup} className="btn-primary">Connect to Gemini 3.1</button>
            </div>
          </div>
        </div>
      )}

      {/* MAIN INTERFACE */}
      <div className="interface-container">

        <header className="chat-header">
          <div className="chat-title">
            <Bot className="chat-title-icon" size={24} />
            <span>{topic ? "Discussion: " + topic : "AI Discussion"}</span>
          </div>

          <div className="mode-selectors">
            <button className={(mode === 'STS' ? "mode-btn active" : "mode-btn")} onClick={() => setMode('STS')} title="Speech-to-Speech">
              STS (Voice)
            </button>
            <button className={(mode === 'TTS' ? "mode-btn active" : "mode-btn")} onClick={() => setMode('TTS')} title="Text-to-Speech">
              TTS (Read out loud)
            </button>
            <button className={(mode === 'TTT' ? "mode-btn active" : "mode-btn")} onClick={() => setMode('TTT')} title="Text-to-Text">
              TTT (Quiet)
            </button>
            <button className="settings-btn" onClick={() => setIsSetupComplete(false)} title="Settings">
              <Settings size={18} />
            </button>
          </div>
        </header>

        <div className="chat-messages">
          {messages.map((msg) => (
            <div key={msg.id} className={"message " + msg.role}>
              <div className="message-content">
                {msg.content}
                {msg.isAudio && (
                  <div className="voice-indicator">
                    <AudioLines size={14} /> Voice Sample Sent
                    <div className="voice-wave">
                      <span></span><span></span><span></span>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ))}

          {isLoading && (
            <div className="message assistant">
              <div className="bot-typing">
                <Bot size={16} color="var(--primary)" />
                <div className="dot"></div>
                <div className="dot"></div>
                <div className="dot"></div>
              </div>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        <div className="chat-input-area">
          <div className="text-input-wrapper">
            <input
              type="text"
              className="input-field"
              placeholder={mode === 'STS' ? "Typing is disabled. Use the microphone." : "Type your answer here..."}
              value={input}
              onChange={e => setInput(e.target.value)}
              disabled={mode === 'STS' || isLoading || isRecording}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSendText(input);
              }}
            />
          </div>

          {mode === 'STS' ? (
            <button
              className={isRecording ? "action-btn mic-btn recording" : "action-btn mic-btn"}
              onClick={isRecording ? stopRecording : startRecording}
              disabled={isLoading}
            >
              {isRecording ? <Square size={20} fill="currentColor" /> : <Mic size={24} />}
            </button>
          ) : (
            <button
              className="action-btn send-btn"
              onClick={() => handleSendText(input)}
              disabled={isLoading || !input.trim()}
            >
              <Send size={20} />
            </button>
          )}
        </div>

      </div>
    </main>
  );
}
