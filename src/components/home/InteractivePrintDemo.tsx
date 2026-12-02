'use client';

import React, { useState } from 'react';
import {
  CheckCircle2,
  CreditCard,
  FileText,
  Printer,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';

export function InteractivePrintDemo() {
  const [stage, setStage] = useState<'ready_to_send' | 'queued' | 'printed'>('queued');

  return (
    <div className="glass-panel rounded-3xl p-4 sm:p-5 space-y-4 relative overflow-hidden">
      {/* Top Window Chrome */}
      <div className="flex items-center justify-between border-b border-slate-200/70 pb-3">
        <div className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-500 animate-pulse" />
          <span className="text-xs font-bold text-slate-800">
            Interactive Queue Preview
          </span>
        </div>
        <span className="rounded-full bg-blue-600/10 px-2.5 py-0.5 font-mono text-[10px] font-bold text-blue-700">
          LIVE DEMO
        </span>
      </div>

      {/* Simulated Customer File Pill */}
      <div className="rounded-2xl bg-white/85 border border-slate-200/90 p-3.5 space-y-2.5 shadow-sm">
        <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
          <span>Customer Phone → Royal Prints</span>
          <span className="font-mono">2 files • 1.8 MB</span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className="flex items-center gap-2 rounded-xl bg-slate-50 p-2 border border-slate-200/70">
            <FileText className="h-4 w-4 text-red-500 shrink-0" />
            <div className="min-w-0">
              <p className="truncate text-[11px] font-bold text-slate-800">resume.pdf</p>
              <p className="text-[10px] text-slate-500">B&amp;W • 2 copies</p>
            </div>
          </div>
          <div className="flex items-center gap-2 rounded-xl bg-slate-50 p-2 border border-slate-200/70">
            <CreditCard className="h-4 w-4 text-blue-600 shrink-0" />
            <div className="min-w-0">
              <p className="truncate text-[11px] font-bold text-slate-800">aadhaar_2in1.pdf</p>
              <p className="text-[10px] text-slate-500">Color • Cut guide</p>
            </div>
          </div>
        </div>

        {stage === 'ready_to_send' && (
          <button
            type="button"
            onClick={() => setStage('queued')}
            className="w-full min-h-[40px] rounded-xl bg-blue-600 text-xs font-bold text-white hover:bg-blue-700 transition inline-flex items-center justify-center gap-1.5"
          >
            <Send className="h-3.5 w-3.5" /> Simulate Customer Send
          </button>
        )}
      </div>

      {/* Simulated Shopkeeper Queue Card */}
      {stage === 'queued' && (
        <div className="squash-settle rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-700 p-4 text-white shadow-lg space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="rounded-lg bg-white/20 px-2 py-0.5 font-mono text-xs font-extrabold">
                #001
              </span>
              <span className="text-sm font-bold">Kunal Sharma</span>
            </div>
            <span className="rounded-full bg-emerald-400/20 px-2 py-0.5 text-[10px] font-semibold text-emerald-100">
              Just arrived
            </span>
          </div>
          <p className="text-xs text-blue-100">
            Click Print below to trigger browser print &amp; watch files vanish instantly:
          </p>
          <button
            type="button"
            onClick={() => setStage('printed')}
            className="w-full min-h-[42px] rounded-xl bg-white text-blue-700 text-xs font-extrabold shadow hover:bg-blue-50 transition inline-flex items-center justify-center gap-1.5"
          >
            <Printer className="h-4 w-4" /> Print &amp; Clear Order
          </button>
        </div>
      )}

      {/* Peak-End Tactile Completion Seal */}
      {stage === 'printed' && (
        <div className="stamp-seal rounded-2xl border border-emerald-200 bg-emerald-50/90 p-4 text-center space-y-2">
          <div className="mx-auto inline-flex h-10 w-10 items-center justify-center rounded-full bg-emerald-600 text-white shadow">
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <p className="text-sm font-extrabold text-emerald-900">
            Printed &amp; Instantly Wiped
          </p>
          <p className="text-[11px] text-emerald-800 inline-flex items-center justify-center gap-1">
            <ShieldCheck className="h-3.5 w-3.5" /> 0 KB remaining on server disk
          </p>
          <div className="pt-1">
            <button
              type="button"
              onClick={() => setStage('ready_to_send')}
              className="inline-flex items-center gap-1 rounded-lg bg-white px-3 py-1.5 text-[11px] font-bold text-slate-700 ring-1 ring-emerald-200 hover:bg-emerald-100/50"
            >
              <RotateCcw className="h-3 w-3" /> Replay Demo
            </button>
          </div>
        </div>
      )}

      <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1">
        <span className="inline-flex items-center gap-1">
          <Sparkles className="h-3 w-3 text-blue-600" /> Interactive UI preview
        </span>
        <span className="font-mono">TR: 0ms retention</span>
      </div>
    </div>
  );
}
