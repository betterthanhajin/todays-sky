import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Today’s Sky | 오늘의 하늘",
  description: "지금의 하늘을 보고, 화면을 좌우로 밀어 새벽부터 밤까지 빛의 변화를 살펴보세요.",
};

export const viewport: Viewport = {
  themeColor: "#0b162b",
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="ko"><body>{children}</body></html>;
}
