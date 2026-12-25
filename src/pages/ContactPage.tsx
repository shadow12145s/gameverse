import React, { useState } from 'react';
import { Mail, Send, CheckCircle2 } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useToast } from '../context/ToastContext';

export function ContactPage() {
  const toast = useToast();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    try {
      await apiFetch('/api/contact', {
        method: 'POST',
        json: { name, email, subject, message },
      });
      setSent(true);
      setName('');
      setEmail('');
      setSubject('');
      setMessage('');
      toast.success('Message delivered to the GAMEVERSE inbox.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to send message.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-8 px-4 py-12 sm:px-6">
      <div className="text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-cyan-400/15 text-cyan-300">
          <Mail className="h-6 w-6" />
        </div>
        <h1 className="mt-4 font-display text-3xl font-bold text-white">Contact &amp; Support</h1>
        <p className="mt-2 text-sm text-gv-muted">
          Questions about publishing a game, reporting an issue, or requesting takedowns? Messages are persisted directly
          to the owner&apos;s Admin Dashboard.
        </p>
      </div>

      {sent ? (
        <div className="gv-panel-elevated p-8 text-center">
          <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-400" />
          <h2 className="mt-3 font-display text-xl font-bold text-white">Message Received</h2>
          <p className="mt-1 text-sm text-gv-muted">Your note has been saved securely for the platform administrator.</p>
          <button type="button" onClick={() => setSent(false)} className="gv-btn-secondary mt-5 text-xs">
            Send Another Message
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="gv-panel-elevated space-y-4 p-6 sm:p-8">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="gv-label">Your Name</label>
              <input required minLength={2} value={name} onChange={(e) => setName(e.target.value)} className="gv-input" />
            </div>
            <div>
              <label className="gv-label">Email Address</label>
              <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="gv-input" />
            </div>
          </div>
          <div>
            <label className="gv-label">Subject</label>
            <input required minLength={3} value={subject} onChange={(e) => setSubject(e.target.value)} className="gv-input" />
          </div>
          <div>
            <label className="gv-label">Message</label>
            <textarea
              required
              minLength={10}
              rows={5}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="gv-input resize-none"
            />
          </div>
          <button type="submit" disabled={sending} className="gv-btn-primary w-full py-3">
            <Send className="h-4 w-4" />
            {sending ? 'Sending...' : 'Send Message'}
          </button>
        </form>
      )}
    </div>
  );
}
