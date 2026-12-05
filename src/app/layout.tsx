import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = { title: "CODEX WRAPPED 2026", description: "Your year with AI coding" };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="ko"><head><link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css" /></head><body>{children}</body></html>; }
