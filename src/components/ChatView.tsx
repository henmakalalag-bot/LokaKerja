import React, { useEffect, useRef, useState } from 'react';
import { Send } from 'lucide-react';
import { CHAT_DEPARTMENTS, type ChatDepartment, type ChatMessage } from '../types/workspace';
import { sendChatMessage, subscribeChatMessages, toMillis } from '../services/firestoreRepo';
import { realtimeClient } from '../services/realtimeClient';

interface ChatViewProps {
  uid: string;
  userName: string;
  initialDepartment: ChatDepartment;
}

export const ChatView: React.FC<ChatViewProps> = ({
  uid,
  userName,
  initialDepartment,
}) => {
  const [channel, setChannel] = useState<ChatDepartment>(initialDepartment);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const unsubDb = subscribeChatMessages(channel, setMessages);
    return () => unsubDb();
  }, [channel]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    try {
      const saved = await sendChatMessage({
        senderId: uid,
        senderName: userName,
        department: channel,
        body: text,
      });
      realtimeClient.sendChatMessage(channel, saved as unknown as Record<string, unknown>);
      setDraft('');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-8 py-6 h-[calc(100vh-8rem)] lg:h-[calc(100vh-2rem)] flex flex-col">
      <div className="mb-4">
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
          Obrolan Tim Lintas Departemen
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Koordinasikan revisi dokumen, jadwal rapat, dan progres tugas secara langsung per kanal departemen.
        </p>
      </div>

      <div className="flex-1 flex flex-col md:flex-row rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden min-h-0">
        {/* Channels */}
        <aside className="md:w-52 border-b md:border-b-0 md:border-r border-slate-200 dark:border-slate-800 p-2.5 flex md:flex-col gap-1 overflow-x-auto shrink-0">
          {CHAT_DEPARTMENTS.map((dept) => (
            <button
              key={dept}
              type="button"
              onClick={() => setChannel(dept)}
              className={`px-3 py-2 text-left text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                channel === dept
                  ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-400'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              # {dept}
            </button>
          ))}
        </aside>

        {/* Thread */}
        <div className="flex-1 flex flex-col min-w-0 min-h-0">
          <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800">
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Kanal {channel}
            </h2>
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {messages.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-12">
                Belum ada percakapan di kanal {channel}. Kirim pesan pertama untuk memulai kolaborasi.
              </p>
            ) : (
              messages.map((m) => {
                const isMine = m.senderId === uid;
                return (
                  <div key={m.id} className={`flex items-start gap-3 ${isMine ? 'flex-row-reverse' : ''}`}>
                    <div
                      className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-semibold text-white shrink-0"
                      style={{ backgroundColor: m.senderColor || '#2563EB' }}
                    >
                      {m.senderInitials}
                    </div>
                    <div className={`max-w-[75%] ${isMine ? 'text-right' : ''}`}>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                        {m.senderName} ·{' '}
                        {toMillis(m.createdAt)
                          ? new Date(toMillis(m.createdAt)).toLocaleTimeString('id-ID', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })
                          : 'Baru saja'}
                      </p>
                      <div
                        className={`inline-block rounded-xl px-4 py-2.5 text-sm leading-relaxed text-left ${
                          isMine
                            ? 'bg-blue-600 text-white'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100'
                        }`}
                      >
                        {m.body}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
            <div ref={endRef} />
          </div>

          <form onSubmit={handleSend} className="p-3 border-t border-slate-200 dark:border-slate-800 flex gap-2">
            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={`Kirim pesan ke #${channel}...`}
              aria-label={`Kirim pesan ke kanal ${channel}`}
              className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            <button
              type="submit"
              disabled={sending || !draft.trim()}
              aria-label="Kirim pesan"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors disabled:opacity-50"
            >
              <Send className="w-4 h-4" />
              <span className="hidden sm:inline">Kirim</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
