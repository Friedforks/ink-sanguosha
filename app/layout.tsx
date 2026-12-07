import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = { title: "墨阵 · 三国杀", description: "五至八人水墨身份牌桌。邀请好友与自带的大模型同台对弈。", icons: { icon: "/favicon.svg" } };
export default function RootLayout({children}:Readonly<{ children:React.ReactNode }>) {
  return <html lang="zh-CN"><body>{children}</body></html>;
}