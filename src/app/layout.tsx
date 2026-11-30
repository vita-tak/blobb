import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "blobb",
  description: "A calm 3D puzzle game.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
