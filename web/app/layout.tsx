import "@fontsource-variable/inter";
import "./globals.css";
import type { Metadata, Viewport } from "next";

export const metadata: Metadata = { title: "FlowOps · Reconciliation Workbench" };
export const viewport: Viewport = { themeColor: "#10120E", colorScheme: "dark" };
export default function Layout({ children }: { children: React.ReactNode }) { return <html lang="en"><body>{children}</body></html>; }
