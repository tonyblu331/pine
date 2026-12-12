import { MonitorSmartphoneIcon, RotateCwIcon } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import type { inspectLayout } from "./layout.ts";
import { analyzeBundle, type FrameBundle } from "./types.ts";

const sizes = [
	["Phone", 320, 640],
	["Tablet", 768, 1024],
	["Desktop", 1440, 900],
] as const;

/** One immutable copy per viewport. This channel never reaches the editor's selection or write handlers. */
function Viewport({ bundle, size }: { bundle: FrameBundle; size: (typeof sizes)[number] }) {
	const [label, width, height] = size;
	const frame = useRef<HTMLIFrameElement>(null);
	const stage = useRef<HTMLDivElement>(null);
	const [report, setReport] = useState<ReturnType<typeof inspectLayout>>();
	const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");

	useLayoutEffect(() => {
		const iframe = frame.current!;
		const box = stage.current!;
		const fit = () => {
			const scale = Math.min(1, box.clientWidth / width);
			box.style.height = `${height * scale}px`;
			iframe.style.transform = `scale(${scale})`;
		};
		const observer = new ResizeObserver(fit);
		observer.observe(box);
		fit();

		const timeout = window.setTimeout(() => setStatus("failed"), 15000);
		let port: MessagePort | undefined;
		const boot = (event: MessageEvent) => {
			const target = iframe.contentWindow;
			if (!target || event.source !== target || event.data?.type !== "booted" || port) return;
			const { port1, port2 } = new MessageChannel();
			port = port1;
			port1.onmessage = ({ data }) => {
				if (data?.type === "port-ready") {
					port1.postMessage({ type: "render", mode: "preview", file: bundle.file, html: analyzeBundle(bundle).instrumentedHtml, assets: bundle.assets });
				} else if (data?.type === "rendered") {
					clearTimeout(timeout);
					setStatus("ready");
					port1.postMessage({ type: "inspect-layout" });
				} else if (data?.type === "layout" && Number.isFinite(data.overflow) && Array.isArray(data.findings)) {
					setReport({
						overflow: data.overflow,
						findings: data.findings.slice(0, 8).filter((item: unknown) => typeof item === "string").map((item: string) => item.slice(0, 160)),
						truncated: Boolean(data.truncated),
					});
				}
			};
			target.postMessage({ type: "init-port" }, "*", [port2]);
		};
		window.addEventListener("message", boot);
		return () => {
			window.removeEventListener("message", boot);
			observer.disconnect();
			clearTimeout(timeout);
			port?.close();
		};
	}, [bundle, width, height]);

	return (
		<section className="flex min-w-0 flex-col gap-2">
			<h3 className="flex items-center justify-between gap-2">
				{label} <span className="text-muted-foreground tabular-nums">{width} × {height}</span>
			</h3>
			<div ref={stage} className="relative mx-auto w-full overflow-hidden rounded-md bg-white ring-1 ring-border" style={{ maxWidth: width }}>
				<iframe ref={frame} src="design.html" sandbox="allow-scripts" title={`${label} preview at ${width}px`}
					className="absolute top-0 left-0 block origin-top-left border-0"
					style={{ width, height, visibility: status === "ready" ? "visible" : "hidden" }} />
				{status === "loading" && <Skeleton className="size-full" />}
				{status === "failed" && <p role="alert" className="size-full bg-muted p-4">Preview unavailable. Try refreshing.</p>}
			</div>
			{report && (
				<div aria-live="polite" className="flex flex-col gap-2">
					<Badge variant={report.overflow > 1 ? "destructive" : "secondary"}>
						{report.overflow > 1 ? `${report.overflow} px horizontal overflow` : "Fits width"}
					</Badge>
					{report.findings.length > 0 && (
						<ul className="flex flex-col gap-1 text-xs wrap-anywhere">
							{report.findings.map((item, i) => <li key={i}>{item}</li>)}
						</ul>
					)}
					{report.truncated && <span className="text-xs text-muted-foreground">Partial results</span>}
				</div>
			)}
		</section>
	);
}

export function ResponsivePreview({ bundle }: { bundle: FrameBundle }) {
	const [snapshot, setSnapshot] = useState<FrameBundle>();
	const [revision, setRevision] = useState(0);
	return (
		<Dialog open={Boolean(snapshot)} onOpenChange={(open) => setSnapshot(open ? bundle : undefined)}>
			<DialogTrigger render={<Button variant="ghost" size="icon-xs" aria-label="Compare screen sizes" title="Compare screen sizes" />}>
				<MonitorSmartphoneIcon />
			</DialogTrigger>
			<DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-[min(94vw,84rem)]">
				<DialogHeader className="min-w-0 pr-8">
					<DialogTitle>Compare screen sizes</DialogTitle>
					<DialogDescription className="truncate">{bundle.file} · Refresh to reload the latest edits.</DialogDescription>
				</DialogHeader>
				<Button variant="outline" size="sm" className="justify-self-start" onClick={() => {
					setSnapshot(bundle);
					setRevision((n) => n + 1);
				}}>
					<RotateCwIcon data-icon="inline-start" /> Refresh
				</Button>
				{snapshot && <div key={revision} className="grid min-w-0 gap-4 md:grid-cols-[minmax(0,3fr)_minmax(0,4fr)_minmax(0,6fr)]">
					{sizes.map((size) => <Viewport key={size[1]} size={size} bundle={snapshot} />)}
				</div>}
			</DialogContent>
		</Dialog>
	);
}
