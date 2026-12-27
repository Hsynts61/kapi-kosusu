"use client";

import React from "react";
import { RotateCcw } from "lucide-react";

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error): void {
    console.error("[Game ErrorBoundary]", error);
  }

  render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div className="flex h-dvh w-screen flex-col items-center justify-center bg-slate-950 p-6 text-center text-white">
          <h1 className="text-xl font-black text-sky-400">
            Bir Grafik/Oyun Hatası Oluştu / Unexpected Error
          </h1>
          <p className="mt-2 max-w-xs text-xs text-slate-300">
            İlerlemen güvende. Oyunu temiz bir şekilde yeniden başlatmak için
            aşağıdaki butona dokun.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-5 flex items-center gap-2 rounded-2xl bg-sky-500 px-6 py-3 text-sm font-black text-white shadow-lg transition hover:bg-sky-400 active:scale-95"
          >
            <RotateCcw className="h-4 w-4" />
            <span>Yeniden Başlat / Reload</span>
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
