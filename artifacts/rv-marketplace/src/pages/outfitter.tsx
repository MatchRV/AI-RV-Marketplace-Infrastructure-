import { useState, useEffect, useRef } from "react";
import { OUTFITTER_PROMPT_KEY } from "@/lib/site-host";
import { Layout } from "@/components/layout";
import { SEO } from "@/components/seo";
import { useChatSession } from "@/hooks/use-chat-session";
import { Send, Loader2, Compass, Heart, Search, HelpCircle, Mic, MicOff } from "lucide-react";
import { useSpeechToText } from "@/hooks/use-speech-to-text";
// ── Suggested questions for open Q&A mode ───────────────────────────────────
const SUGGESTED_QUESTIONS = [
  { label: "What's the difference between a fifth wheel and a travel trailer?", icon: HelpCircle },
  { label: "What should I look for in a used RV?", icon: Search },
  { label: "Can I full-time in an RV?", icon: Compass },
  { label: "Show me RVs", icon: Heart },
];

export function Outfitter() {
  const { messages, sendMessage, isTyping, stage, messagesEndRef } = useChatSession("shop");
  const [input, setInput] = useState("");
  const [showSuggestions, setShowSuggestions] = useState(true);
  // Hide suggestions after first user message
  useEffect(() => {
    if (messages.length > 1) {
      setShowSuggestions(false);
    }
  }, [messages]);

  const seededPrompt = useRef(false);
  useEffect(() => {
    if (seededPrompt.current) return;
    let prompt = "";
    try {
      prompt = sessionStorage.getItem(OUTFITTER_PROMPT_KEY) ?? "";
      if (prompt) sessionStorage.removeItem(OUTFITTER_PROMPT_KEY);
    } catch {
      prompt = "";
    }
    if (!prompt.trim()) return;
    seededPrompt.current = true;
    void sendMessage(prompt.trim());
  }, [sendMessage]);

  const { status: micStatus, toggle: toggleMic } = useSpeechToText({
    onResult: (transcript) => setInput(prev => prev ? `${prev} ${transcript}` : transcript),
  });

  const handleSend = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const text = input.trim();
    if (!text || isTyping) return;
    setInput("");
    await sendMessage(text);
  };

  const handleSuggestionClick = (question: string) => {
    setShowSuggestions(false);
    sendMessage(question);
  };

  return (
    <Layout>
      <SEO
        title="RV Outfitter — Your Personal RV Expert"
        description="Ask any RV question or let our AI Outfitter help you find the perfect RV for your lifestyle. Free, no pressure."
        canonical="https://matchrv.com/outfitter"
      />

      <div className="flex min-w-0 flex-col h-[calc(100dvh-8.5rem)] md:h-[calc(100dvh-5rem)]">

        {/* Header */}
        <section className="bg-[#0B1117] text-white py-5 px-4 flex-shrink-0">
          <div className="max-w-3xl mx-auto">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-[#00CED1]/20 flex items-center justify-center flex-shrink-0">
                <Compass className="w-5 h-5 text-[#00CED1]" />
              </div>
              <div>
                <h1 className="text-lg font-display font-black tracking-tight">RV Outfitter</h1>
              </div>
            </div>
          </div>
        </section>

        {/* Chat area */}
        <div className="flex-1 bg-background flex flex-col overflow-hidden">
          <div className="flex-1 overflow-y-auto">
            <div className="max-w-3xl mx-auto px-4 py-6 flex flex-col gap-3">

              {/* Messages */}
              {messages.map((msg, i) => (
                <div key={i} className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
                  {msg.role === "assistant" && (
                    <div className="w-7 h-7 rounded-full bg-[#0B1117] flex items-center justify-center flex-shrink-0 mr-2 mt-0.5">
                      <Compass className="w-3.5 h-3.5 text-[#00CED1]" />
                    </div>
                  )}
                  <div
                    className={`max-w-[82%] break-words rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                      msg.role === "user"
                        ? "bg-[#0B1117] text-white rounded-br-sm"
                        : "bg-white border border-[#E2E8F0] text-[#161d1d] rounded-bl-sm shadow-sm"
                    }`}
                  >
                    {msg.content}
                  </div>
                </div>
              ))}

              {/* Typing indicator */}
              {isTyping && (
                <div className="flex justify-start">
                  <div className="w-7 h-7 rounded-full bg-[#0B1117] flex items-center justify-center flex-shrink-0 mr-2">
                    <Compass className="w-3.5 h-3.5 text-[#00CED1]" />
                  </div>
                  <div className="bg-white border border-[#E2E8F0] rounded-2xl rounded-bl-sm px-4 py-3 shadow-sm">
                    <div className="flex gap-1 items-center h-4">
                      {[0, 150, 300].map(delay => (
                        <div
                          key={delay}
                          className="w-1.5 h-1.5 bg-[#3b4949] rounded-full animate-bounce"
                          style={{ animationDelay: `${delay}ms` }}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Suggested questions (shown initially) */}
              {showSuggestions && messages.length <= 1 && !isTyping && (
                <div className="mt-4">
                  <p className="text-xs text-[#3b4949] mb-3 font-medium">Or try one of these:</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {SUGGESTED_QUESTIONS.map((q) => {
                      const Icon = q.icon;
                      return (
                        <button
                          key={q.label}
                          onClick={() => handleSuggestionClick(q.label)}
                          className="text-left px-4 py-3 bg-white border border-[#E2E8F0] rounded-xl text-sm text-[#161d1d] hover:border-[#0B1117] hover:bg-[#00CED1]/5 transition flex items-start gap-2.5"
                        >
                          <Icon className="w-4 h-4 text-[#0B1117] flex-shrink-0 mt-0.5" />
                          <span>{q.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>
          </div>

          {/* Input area */}
          <div className="bg-white border-t border-[#E2E8F0] shadow-md flex-shrink-0">
            <form onSubmit={handleSend} className="max-w-3xl mx-auto px-4 py-3 flex gap-2">
              <input
                type="text"
                value={input}
                onChange={e => setInput(e.target.value)}
                placeholder={micStatus === "listening"
                  ? "Listening…"
                  : stage === "knowledge" || messages.length <= 1
                    ? "Ask me anything about RVs..."
                    : "Type your answer…"
                }
                className={`min-w-0 flex-1 px-3 py-3 rounded-xl border text-base text-[#161d1d] placeholder:text-[#6b7a7a] focus:outline-none bg-white transition ${
                  micStatus === "listening"
                    ? "border-red-400 focus:border-red-400 bg-red-50"
                    : "border-[#E2E8F0] focus:border-[#0B1117]"
                }`}
                disabled={isTyping}
              />
              {micStatus !== "unsupported" && (
                <button
                  type="button"
                  onClick={toggleMic}
                  disabled={isTyping}
                  title={micStatus === "listening" ? "Stop recording" : "Speak your answer"}
                  className={`w-12 h-12 rounded-xl flex items-center justify-center transition flex-shrink-0 disabled:opacity-40 ${
                    micStatus === "listening"
                      ? "bg-red-500 text-white animate-pulse"
                      : "bg-[#eef5f4] text-[#3b4949] hover:bg-[#E2E8F0]"
                  }`}
                >
                  {micStatus === "listening" ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                </button>
              )}
              <button
                type="submit"
                aria-label="Send" disabled={!input.trim() || isTyping}
                className="w-12 h-12 rounded-xl bg-[#0B1117] text-white flex items-center justify-center hover:bg-[#002829] transition disabled:opacity-40 flex-shrink-0"
              >
                {isTyping ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              </button>
            </form>
          </div>
        </div>

      </div>
    </Layout>
  );
}
