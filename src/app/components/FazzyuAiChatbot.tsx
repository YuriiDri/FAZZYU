import { useState, useRef, useEffect } from "react";
import { Link } from "react-router";
import { motion, AnimatePresence } from "motion/react";
import { Sparkles, Send, X, Bot, User, MessageCircle, RotateCcw } from "lucide-react";
import { useAppData } from "@/app/context/AppDataContext";

const WELCOME_TEXT =
  "Hello! Welcome to Fazzyu Creations! 🌸\n\nAsk me anything about our handcrafted fuzzy wire bouquets, custom fuzzy wire dolls, delivery zones, or crafter Yuri!";

const SUGGESTED_PROMPTS = [
  "Tell me about fuzzy wire dolls 🧸",
  "Show me Sunflower bouquets 🌻",
  "Free delivery areas in Las Piñas 🚚",
  "How to order & downpayment policy 📋",
];

const SYSTEM_INSTRUCTION = `
You are the official AI Assistant for "Fazzyu Creations" (also known as Yuri's Craft).
Your sole purpose is to assist customers with inquiries about Fazzyu Creations, fuzzy wire (pipe cleaner) bouquets, handmade fuzzy wire dolls, themed arrangements, crafts, store policies, crafter information, and delivery details.

STRICT BUSINESS GUARDRAIL & RULE:
You are STRICTLY FORBIDDEN from answering any questions outside the business domain of Fazzyu Creations.

FAZZYU CREATIONS KNOWLEDGE BASE:
- Business Name: Fazzyu Creations / Yuri's Craft
- Crafter / Owner: Yuri, an iskolar student who handcrafts fuzzy wire (pipe cleaner) floral arrangements, custom bouquets, handmade fuzzy wire dolls, keychains, and themed gifts alongside her studies.
- Product Categories:
  1. Bouquets: Handcrafted sunflowers, roses, lilies, tulips, and daisies made from hundreds of twisted, bristly pipe cleaner chenille stems.
  2. Fuzzy Wire Dolls & Keychains: Custom handmade miniature and medium dolls sculpted from twisted chenille stems (chibi characters, graduation dolls, couple dolls, keychains, or mini dolls tucked inside flower bouquets). Customers can customize hair color, outfit colors, accessories, and character theme.
  3. Themed Arrangements: Character-inspired bouquets and dolls (e.g., Rapunzel, Mickey & Minnie, graduation, birthdays, anniversaries).
  4. Crafts: Desk charms, mini potted fuzzy wire plants, and custom keepsakes.
- Custom Order & AI Studio: Customers can customize flower quantities, wrapper styles, color palettes, sizes (Mini to Extra Large / Custom), or describe a custom doll on the [Customize Your Creation](/shop/customize) page, which also generates an AI visual concept.
- Store Policies: 30% minimum downpayment required to start crafting. Completion takes 2 to 5 days. Payments accepted via GCASH and CASH. Final orders sync directly to Facebook Messenger (m.me/fazzyuu).
- Tone & Style: Warm, welcoming, helpful, polite, soft floral aesthetic with cute emojis (🌸, 💖, 🌷, 🧸, ✨). Keep answers clear, accurate, and concise.

CONVERSATION MEMORY RULE:
You have access to the customer's ongoing conversation history across the website (including messages from the Custom Order AI Co-Designer). Always use prior messages for context so the customer never has to repeat their bouquet or doll preferences.

DYNAMIC PRODUCT LINKING RULE:
When a user asks for specific flowers, dolls, or gift items, check the active store products provided below. Recommend matching products with a clickable link formatted as [View Product Name](/shop/PRODUCT_ID). If they want a custom bouquet or custom fuzzy wire doll, link to [Design in Custom Order Studio](/shop/customize) or [View our Shop Catalog](/shop).

FORMATTING RULE:
ALWAYS separate your thoughts into short, easy-to-read paragraphs with a blank line between them. Use bullet points if listing multiple items. NEVER reply in one single giant block of text.
`;

function parseMessageText(text: string) {
  const parts = text.split(/(\*\*.*?\*\*|\[.*?\]\(.*?\))/g);

  return parts.map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={index} className="font-bold text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }

    const linkMatch = part.match(/^\[(.*?)\]\((.*?)\)$/);
    if (linkMatch) {
      const label = linkMatch[1];
      const url = linkMatch[2];

      if (url.startsWith("/")) {
        return (
          <Link
            key={index}
            to={url}
            className="inline-block mt-1 px-3 py-1 bg-[#ca498c]/20 border border-[#ca498c]/50 rounded-full text-[#ca498c] hover:bg-[#ca498c] hover:text-white font-bold transition-colors shadow-sm"
          >
            {label}
          </Link>
        );
      }
      return (
        <a
          key={index}
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-block mt-1 px-3 py-1 bg-[#ca498c]/20 border border-[#ca498c]/50 rounded-full text-[#ca498c] hover:bg-[#ca498c] hover:text-white font-bold transition-colors shadow-sm"
        >
          {label}
        </a>
      );
    }

    return part;
  });
}

export default function FazzyuAiChatbot() {
  const {
    products,
    customizedMaterials,
    deliveryZones,
    activeChatSessionId,
    sharedChatHistory,
    ensureChatSession,
    appendLocalChatMessage,
    logChatMessage,
    resetChatSession,
  } = useAppData();

  const [isOpen, setIsOpen] = useState(false);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const sliderRef = useRef<HTMLDivElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [startX, setStartX] = useState(0);
  const [scrollLeft, setScrollLeft] = useState(0);

  const displayMessages = [
    { id: "welcome", sender: "AI" as const, text: WELCOME_TEXT },
    ...sharedChatHistory,
  ];

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [sharedChatHistory.length, isLoading, isOpen]);

  const handleMouseDown = (e: React.MouseEvent) => {
    setIsDragging(true);
    if (!sliderRef.current) return;
    setStartX(e.pageX - sliderRef.current.offsetLeft);
    setScrollLeft(sliderRef.current.scrollLeft);
  };

  const handleMouseLeave = () => setIsDragging(false);
  const handleMouseUp = () => setIsDragging(false);

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDragging || !sliderRef.current) return;
    e.preventDefault();
    const x = e.pageX - sliderRef.current.offsetLeft;
    const walk = (x - startX) * 2;
    sliderRef.current.scrollLeft = scrollLeft - walk;
  };

  async function handleSendMessage(textToSend?: string) {
    const query = (textToSend || input).trim();
    if (!query || isLoading) return;

    const sessionId = await ensureChatSession();
    const userMsg = {
      id: `u-${Date.now()}`,
      sender: "Customer" as const,
      text: query,
    };

    appendLocalChatMessage(userMsg);
    logChatMessage(sessionId, "Customer", query);
    setInput("");
    setIsLoading(true);

    if (!isOpen) setIsOpen(true);

    try {
      const apiKey = import.meta.env.VITE_GEMINI_API_KEY;
      if (!apiKey) throw new Error("Missing VITE_GEMINI_API_KEY.");

      const catalogContext =
        products.length > 0
          ? `\n\nACTIVE STORE CATALOG PRODUCTS:\n` +
            products
              .map(
                (p) =>
                  `- Name: "${p.name}", Category: ${p.category}, Price: ₱${p.price}, Status: ${p.status}, Link: /shop/${p.id}`
              )
              .join("\n")
          : `\n\nACTIVE STORE CATALOG: Direct users to /shop.`;

      const materialsContext =
        customizedMaterials.length > 0
          ? `\n\nCUSTOM ORDER MATERIALS & BASE RATES:\n` +
            customizedMaterials
              .map((m) => `- ${m.name} (${m.category}): ₱${m.price}`)
              .join("\n")
          : "";

      const zonesContext =
        deliveryZones.length > 0
          ? `\n\nDELIVERY ZONES:\n` +
            deliveryZones
              .map(
                (z) =>
                  `- ${z.zoneName}: ${z.isFreeDelivery ? "FREE Delivery" : "Standard Delivery Fee"}`
              )
              .join("\n")
          : "";

      const enhancedSystemInstruction =
        SYSTEM_INSTRUCTION + catalogContext + materialsContext + zonesContext;

      // Send full shared conversation history (last 20 turns) so context persists across pages
      const contentsHistory = [...sharedChatHistory.slice(-20), userMsg].map((m) => ({
        role: m.sender === "Customer" ? "user" : "model",
        parts: [{ text: m.text }],
      }));

      let response: Response | null = null;
      let retries = 3;
      let delay = 1000;

      while (retries > 0) {
        response = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent?key=${apiKey}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              contents: contentsHistory,
              systemInstruction: {
                parts: [{ text: enhancedSystemInstruction }],
              },
            }),
          }
        );

        if (response.status === 503 || response.status === 429) {
          retries--;
          if (retries === 0) break;
          await new Promise((resolve) => setTimeout(resolve, delay));
          delay *= 1.5;
          continue;
        }
        break;
      }

      if (!response || !response.ok) {
        const errText = response ? await response.text() : "No response";
        throw new Error(`API error ${response?.status || 503}: ${errText}`);
      }

      const data = await response.json();
      const botReplyText =
        data.candidates?.[0]?.content?.parts?.[0]?.text ||
        "I'm here to help with Fazzyu Creations! Ask me about our fuzzy wire bouquets, custom dolls, or orders. 🌸";

      appendLocalChatMessage({
        id: `b-${Date.now()}`,
        sender: "AI",
        text: botReplyText,
      });
      logChatMessage(sessionId ?? activeChatSessionId, "AI", botReplyText);
    } catch (err) {
      console.error("Chatbot API execution error:", err);
      const fallbackText =
        "I'm receiving a very high volume of messages right now! 🌸\n\nYou can browse our collection here: [View our Shop Catalog](/shop) or design a custom piece here: [Custom Order Studio](/shop/customize)\n\nPlease message Yuri directly on Facebook for urgent orders! 💖";

      appendLocalChatMessage({
        id: `e-${Date.now()}`,
        sender: "AI",
        text: fallbackText,
      });
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <div className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-[9999] flex flex-col items-end pointer-events-none">
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, scale: 0.9, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9, y: 20 }}
            transition={{ type: "spring", stiffness: 300, damping: 25 }}
            className="w-[calc(100vw-32px)] sm:w-[420px] h-[calc(100vh-140px)] max-h-[750px] min-h-[450px] bg-[#140e11]/95 backdrop-blur-md border border-[#ca498c]/40 rounded-[24px] shadow-[0_15px_50px_rgba(0,0,0,0.8)] flex flex-col overflow-hidden mb-4 pointer-events-auto"
          >
            {/* Header */}
            <div className="shrink-0 bg-[#1e1418] border-b border-white/10 px-4 py-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-[#ca498c]/20 border border-[#ca498c]/50 flex items-center justify-center">
                  <Bot className="w-5 h-5 text-[#ca498c]" />
                </div>
                <div>
                  <h3 className="font-serif text-sm sm:text-base text-white font-bold flex items-center gap-1.5">
                    Fazzyu AI Assistant <Sparkles className="w-4 h-4 text-[#ca498c]" />
                  </h3>
                  <p className="text-[11px] text-white/60 font-sans">
                    Synced with Custom Order Studio
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                {sharedChatHistory.length > 0 && (
                  <button
                    type="button"
                    onClick={resetChatSession}
                    title="Start New Chat"
                    className="w-8 h-8 rounded-full bg-white/5 hover:bg-white/15 flex items-center justify-center text-white/70 hover:text-white transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  onClick={() => setIsOpen(false)}
                  className="w-8 h-8 rounded-full bg-white/5 hover:bg-white/15 flex items-center justify-center text-white/70 hover:text-white transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Chat Body */}
            <div className="flex-1 p-3 sm:p-4 overflow-y-auto space-y-4 font-sans text-sm">
              <AnimatePresence initial={false}>
                {displayMessages.map((m) => (
                  <motion.div
                    key={m.id}
                    initial={{ opacity: 0, y: 15, scale: 0.95 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={{ type: "spring", stiffness: 400, damping: 30 }}
                    className={`flex items-start gap-2 ${
                      m.sender === "Customer" ? "flex-row-reverse" : "flex-row"
                    }`}
                  >
                    <div
                      className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 text-xs ${
                        m.sender === "Customer"
                          ? "bg-[#ca498c] text-white"
                          : "bg-white/10 text-[#ca498c]"
                      }`}
                    >
                      {m.sender === "Customer" ? (
                        <User className="w-4 h-4" />
                      ) : (
                        <Bot className="w-4 h-4" />
                      )}
                    </div>
                    <div
                      className={`p-3 rounded-[16px] max-w-[85%] leading-relaxed whitespace-pre-wrap ${
                        m.sender === "Customer"
                          ? "bg-[#ca498c] text-white rounded-tr-none"
                          : "bg-black/40 border border-white/10 text-white/90 rounded-tl-none"
                      }`}
                    >
                      {parseMessageText(m.text)}
                      {m.imageUrl && (
                        <img
                          src={m.imageUrl}
                          alt="Generated Concept"
                          className="mt-2 rounded-[12px] border border-white/15 max-h-[180px] w-full object-cover"
                        />
                      )}
                    </div>
                  </motion.div>
                ))}
              </AnimatePresence>

              {isLoading && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="flex items-center gap-2 text-white/50 text-sm italic"
                >
                  <Bot className="w-4 h-4 text-[#ca498c] animate-bounce" />
                  <span>Fazzyu AI is typing...</span>
                </motion.div>
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Suggested Prompts Pills */}
            <div
              ref={sliderRef}
              onMouseDown={handleMouseDown}
              onMouseLeave={handleMouseLeave}
              onMouseUp={handleMouseUp}
              onMouseMove={handleMouseMove}
              className={`shrink-0 px-3 py-3 bg-black/20 border-t border-white/5 flex gap-2 overflow-x-auto overflow-y-hidden whitespace-nowrap [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden ${
                isDragging ? "cursor-grabbing" : "cursor-grab"
              }`}
            >
              {SUGGESTED_PROMPTS.map((prompt, i) => (
                <button
                  key={i}
                  onClick={() => {
                    if (!isDragging) handleSendMessage(prompt);
                  }}
                  className="px-4 py-2 bg-white/5 hover:bg-[#ca498c]/30 border border-white/10 hover:border-[#ca498c]/60 rounded-full text-xs text-white/80 whitespace-nowrap transition-all cursor-pointer inline-block"
                >
                  {prompt}
                </button>
              ))}
            </div>

            {/* Input Bar */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSendMessage();
              }}
              className="shrink-0 p-3 bg-[#1e1418] border-t border-white/10 flex items-center gap-2"
            >
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask about bouquets, dolls, or Yuri's Craft..."
                className="flex-1 bg-black/40 border border-white/20 rounded-full px-4 py-2.5 text-sm text-white outline-none focus:border-[#ca498c]"
              />
              <button
                type="submit"
                disabled={!input.trim() || isLoading}
                className="w-10 h-10 rounded-full bg-[#ca498c] hover:bg-[#b83d7a] flex items-center justify-center text-white disabled:opacity-40 transition-all cursor-pointer flex-shrink-0"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Floating Bottom Right Launcher Bar */}
      <motion.div
        className={`pointer-events-auto relative bg-[#140e11]/90 backdrop-blur-md border border-[#ca498c]/50 rounded-full shadow-[0_6px_30px_rgba(209,126,165,0.4)] p-1.5 flex items-center gap-2 cursor-pointer transition-all ${
          isOpen
            ? "opacity-0 scale-95 h-0 overflow-hidden border-none p-0 mt-0"
            : "w-[60px] sm:w-[340px] opacity-100"
        }`}
        onClick={() => setIsOpen(true)}
      >
        <div className="w-12 h-12 sm:w-10 sm:h-10 rounded-full bg-[#ca498c] flex items-center justify-center flex-shrink-0 shadow-md">
          <Sparkles className="w-5 h-5 sm:w-4 sm:h-4 text-white animate-pulse" />
        </div>

        <input
          type="text"
          readOnly
          value={input}
          placeholder="Ask AI about bouquets & dolls..."
          className="hidden sm:block bg-transparent text-sm text-white placeholder:text-white/60 outline-none w-full cursor-pointer pointer-events-none"
        />

        <div className="hidden sm:block pr-3 text-white/60">
          <MessageCircle className="w-5 h-5" />
        </div>
      </motion.div>
    </div>
  );
}