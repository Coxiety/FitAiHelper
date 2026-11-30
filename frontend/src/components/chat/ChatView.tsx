"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { chatApi, type ChatMessage } from "@/lib/chat";
import { useChatStore } from "@/store/chat-store";
import { useAuthStore } from "@/store/auth-store";
import { ChatBubble, TypingIndicator } from "@/components/chat/ChatBubble";
import { ChatInput, type ChatInputHandle } from "@/components/chat/ChatInput";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { AppHeader } from "@/components/layout/AppHeader";

const SUGGESTIONS = [
  "Hôm nay tôi nên ăn bao nhiêu calo?",
  "Một tô phở bò bao nhiêu calo?",
  "Tôi nên tập chương trình nào?",
  "Hướng dẫn tôi tập squat đúng kỹ thuật",
];

export function ChatView() {
  const router = useRouter();
  const { isAuthenticated } = useAuthStore();
  const {
    sessions,
    currentSessionId,
    activeSessions,
    setSessions,
    addSession,
    setCurrentSession,
    removeSession,
    setMessages,
    appendMessage,
  } = useChatStore();

  const [loadingSessions, setLoadingSessions] = useState(true);
  const [isSending, setIsSending] = useState(false);
  const inputRef = useRef<ChatInputHandle>(null);
  const [error, setError] = useState("");
  const bottomRef = useRef<HTMLDivElement>(null);

  const messages = currentSessionId ? activeSessions[currentSessionId] ?? [] : [];

  // ── Auth Guard: Kiểm tra đăng nhập ─────────────────────────────────────────
  useEffect(() => {
    const hasToken = typeof window !== "undefined" && !!localStorage.getItem("access_token");
    if (!isAuthenticated && !hasToken) {
      router.replace("/login");
    }
  }, [isAuthenticated, router]);

  // ── Khôi phục lịch sử khi vào trang hoặc F5 ─────────────────────────────────
  useEffect(() => {
    if (!isAuthenticated) return;
    let isMounted = true;

    const loadHistory = async () => {
      try {
        setLoadingSessions(true);
        const fetchedSessions = await chatApi.getSessions();
        if (!isMounted) return;
        setSessions(fetchedSessions);

        if (fetchedSessions.length > 0) {
          const firstId = fetchedSessions[0].id;
          setCurrentSession(firstId);
          const msgs = await chatApi.getSessionMessages(firstId);
          if (!isMounted) return;
          setMessages(firstId, msgs);
        }
      } catch (err: any) {
        if (err?.status === 401) {
          router.replace("/login");
        } else {
          setError("Không thể tải lịch sử trò chuyện. Vui lòng thử lại sau.");
        }
      } finally {
        if (isMounted) setLoadingSessions(false);
      }
    };

    loadHistory();
    return () => {
      isMounted = false;
    };
  }, [isAuthenticated, router, setSessions, setCurrentSession, setMessages]);

  // Cuộn xuống tin nhắn mới nhất
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isSending]);

  // ── Chọn phiên chat từ Sidebar ─────────────────────────────────────────────
  const handleSelectSession = async (sessionId: string) => {
    if (currentSessionId === sessionId) return;
    setCurrentSession(sessionId);
    setError("");

    if (!activeSessions[sessionId]) {
      try {
        const msgs = await chatApi.getSessionMessages(sessionId);
        setMessages(sessionId, msgs);
      } catch (err: any) {
        if (err?.status === 401) {
          router.replace("/login");
        } else {
          setError("Không thể tải tin nhắn của phiên này.");
        }
      }
    }
  };

  // ── Xoá phiên (của chính mình) ─────────────────────────────────────────────
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const handleDeleteSession = async (sessionId: string) => {
    setDeletingId(sessionId);
    setError("");
    try {
      await chatApi.deleteSession(sessionId);
      removeSession(sessionId);
      setConfirmDeleteId(null);
    } catch (err: any) {
      if (err?.status === 401) {
        router.replace("/login");
        return;
      }
      setError(err?.status === 404 ? "Phiên này không còn tồn tại." : "Không xoá được cuộc trò chuyện. Vui lòng thử lại.");
    } finally {
      setDeletingId(null);
    }
  };

  // ── Bắt đầu cuộc trò chuyện mới ───────────────────────────────────────────
  const handleNewSession = () => {
    setCurrentSession(null);
    setError("");
  };

  // ── Gửi tin nhắn ───────────────────────────────────────────────────────────
  const handleSend = async (content: string) => {
    setError("");
    setIsSending(true);

    const tempUserMsg: ChatMessage = {
      id: crypto.randomUUID(),
      session_id: currentSessionId || "pending",
      role: "user",
      content,
      created_at: new Date().toISOString(),
    };

    // Nếu đã ở trong session, hiển thị trước tin nhắn của user trên UI
    if (currentSessionId) {
      appendMessage(currentSessionId, tempUserMsg);
    }

    try {
      const res = await chatApi.sendMessage({
        message: content,
        session_id: currentSessionId || undefined,
      });

      const aiMsg: ChatMessage = {
        id: crypto.randomUUID(),
        session_id: res.session_id,
        role: "assistant",
        content: res.reply,
        sources: res.sources ?? [],
        writes: res.writes ?? [],
        created_at: new Date().toISOString(),
      };

      if (!currentSessionId) {
        // Tạo phiên mới thành công
        addSession({
          id: res.session_id,
          title: content.length > 50 ? content.slice(0, 50) + "..." : content,
          created_at: new Date().toISOString(),
        });
        setCurrentSession(res.session_id);
        setMessages(res.session_id, [
          { ...tempUserMsg, session_id: res.session_id },
          aiMsg,
        ]);
      } else {
        appendMessage(currentSessionId, aiMsg);
      }
    } catch (err: any) {
      if (err?.status === 401) {
        router.replace("/login");
        return;
      }
      setError(
        err?.message ||
          "Không thể nhận phản hồi từ FitAI. Vui lòng kiểm tra lại kết nối và thử lại."
      );
      // Ném lỗi để ChatInput KHÔNG xóa nội dung ô nhập
      throw err;
    } finally {
      setIsSending(false);
    }
  };

  if (!isAuthenticated) return null;

  return (
    <div className="flex h-screen flex-col bg-canvas">
      <AppHeader />
      <div className="flex min-h-0 flex-1">
      {/* ── Sidebar: Danh sách phiên chat ─────────────────────────────────── */}
      <aside className="hidden w-64 flex-col border-r border-line bg-surface md:flex">
        <div className="flex items-center justify-between border-b border-line px-4 py-4">
          <span className="font-serif text-base font-semibold text-ink">Sổ lưu trữ hội thoại</span>
          <Button size="sm" variant="ghost" onClick={handleNewSession}>
            + Mới
          </Button>
        </div>
        <nav className="flex-1 overflow-y-auto p-2 space-y-1">
          {loadingSessions ? (
            <p className="px-2 py-4 text-center text-xs text-muted">
              Đang tải lịch sử...
            </p>
          ) : sessions.length === 0 ? (
            <p className="px-2 py-4 text-center text-xs text-muted">
              Chưa có cuộc trò chuyện nào
            </p>
          ) : (
            sessions.map((session) =>
              confirmDeleteId === session.id ? (
                <div key={session.id} className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
                  <p className="mb-1.5">Xoá cuộc trò chuyện này và mọi tin nhắn? Không hoàn tác được.</p>
                  <div className="flex gap-2">
                    <Button size="sm" variant="danger" loading={deletingId === session.id}
                            onClick={() => handleDeleteSession(session.id)}>
                      Xoá
                    </Button>
                    <Button size="sm" variant="ghost" disabled={deletingId === session.id}
                            onClick={() => setConfirmDeleteId(null)}>
                      Không
                    </Button>
                  </div>
                </div>
              ) : (
                <div key={session.id} className="group flex items-center gap-1">
                  <button
                    onClick={() => handleSelectSession(session.id)}
                    className={`min-w-0 flex-1 rounded-lg px-3 py-2.5 text-left text-sm transition-colors truncate block ${
                      currentSessionId === session.id
                        ? "bg-brand-100/80 text-brand-800 font-medium"
                        : "text-muted hover:bg-surface-muted hover:text-ink"
                    }`}
                  >
                    {session.title ?? "Cuộc trò chuyện mới"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(session.id)}
                    aria-label="Xoá cuộc trò chuyện"
                    title="Xoá cuộc trò chuyện"
                    className="shrink-0 rounded px-2 py-1 text-xs text-muted hover:bg-red-50 hover:text-red-600"
                  >
                    ✕
                  </button>
                </div>
              )
            )
          )}
        </nav>
      </aside>

      {/* ── Khung chat chính ──────────────────────────────────────────────── */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {/* Header */}
        <header className="flex items-center justify-between border-b border-line bg-surface px-6 py-3">
          <div className="flex items-center gap-2">
            <div className="h-2 w-2 rounded-full bg-brand-600" />
            <span className="font-serif text-base font-semibold text-ink">
              Bàn Tư Vấn Dinh Dưỡng &amp; Thể Hình
            </span>
            <span className="text-xs text-muted hidden sm:inline">
              — Đối chiếu dữ liệu Viện Dinh Dưỡng VN &amp; ISSN
            </span>
          </div>
          <div className="flex items-center gap-2">
            <div className="md:hidden">
              <Button size="sm" variant="ghost" onClick={handleNewSession}>
                + Cuộc trò chuyện mới
              </Button>
            </div>
          </div>
        </header>

        {/* Nội dung tin nhắn */}
        <div className="flex-1 overflow-y-auto px-4 py-6 md:px-8">
          {!currentSessionId && messages.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center">
              <span aria-hidden className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-line bg-surface text-brand-700 shadow-xs">
                <Sparkles className="h-5 w-5" />
              </span>
              <h2 className="font-serif text-2xl font-semibold text-ink">
                Hôm nay bạn cần phân tích chỉ số hay bữa ăn nào?
              </h2>
              <p className="mt-2 max-w-md text-sm text-muted">
                Đặt câu hỏi về lượng calo món ăn Việt, điều chỉnh macro theo mục tiêu, hoặc lộ trình tập luyện khoa học.
              </p>
              {/* Gợi ý câu hỏi: bấm chỉ điền vào ô nhập, không tự gửi */}
              <div className="mt-6 grid w-full max-w-xl gap-2.5 sm:grid-cols-2">
                {SUGGESTIONS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => inputRef.current?.setDraft(q)}
                    className="rounded-(--radius-control) border border-line bg-surface px-4 py-3 text-left text-sm text-ink shadow-xs transition-colors hover:border-brand-600/40 hover:bg-brand-50/70 outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="mx-auto max-w-3xl space-y-4">
              {messages.map((msg) => (
                <ChatBubble
                  key={msg.id}
                  role={msg.role}
                  content={msg.content}
                  sources={msg.sources}
                  writes={msg.writes}
                  createdAt={msg.created_at}
                />
              ))}

              {/* Trạng thái đang trả lời (Typing indicator) */}
              {isSending && <TypingIndicator />}

              <div ref={bottomRef} />
            </div>
          )}
        </div>

        {/* Ô nhập tin nhắn */}
        <div className="border-t border-line bg-surface px-4 py-4 md:px-8">
          <div className="mx-auto max-w-3xl">
            {error && (
              <div className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-600 ring-1 ring-red-200 flex items-center justify-between">
                <span>{error}</span>
                <button
                  type="button"
                  onClick={() => setError("")}
                  className="text-red-400 hover:text-red-600 font-semibold px-2"
                >
                  ✕
                </button>
              </div>
            )}
            <ChatInput ref={inputRef} onSend={handleSend} disabled={isSending} />
            <p className="mt-2 text-center text-xs text-muted">
              Thông số mang tính tham khảo khoa học. Luôn tham vấn chuyên gia y tế nếu bạn có bệnh lý nền hay chấn thương.
            </p>
          </div>
        </div>
      </div>
      </div>
    </div>
  );
}
