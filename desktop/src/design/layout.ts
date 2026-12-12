/** Read only after layout settles, and only in the disposable comparison frames. */
export function inspectLayout(label: (element: Element) => string) {
	const root = document.documentElement;
	const width = root.clientWidth;
	const overflow = Math.max(0, root.scrollWidth - width);
	const findings: string[] = [];
	const contained = new WeakSet<Element>();
	const edges = new Map<string, { node: HTMLElement; distance: number; priority: number }>();
	const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT);
	let visited = 0;
	let truncated = false;
	for (let node = walker.nextNode(); node; node = walker.nextNode()) {
		if (++visited > 2000 || findings.length + edges.size >= 8) {
			truncated = true;
			break;
		}
		// The walker visits parents first. Ignore descendants of carousels and clipped regions.
		if (!(node instanceof Element)) continue;
		const inside = node.parentElement && contained.has(node.parentElement);
		const style = getComputedStyle(node);
		if (inside || style.overflowX !== "visible") contained.add(node);
		if (!(node instanceof HTMLElement) || style.visibility !== "visible" || style.opacity === "0") continue;
		const box = node.getBoundingClientRect();
		if (!box.width || !box.height) continue;
		if (overflow > 1 && !inside) {
			// A single wide control can stretch an entire grid. Show one example per edge.
			const priority = (node.matches("button,input,select,textarea,img,video,canvas,table,pre") ? 2 : 0) + (node.id ? 1 : 0);
			for (const side of ["left", "right"] as const) {
				const distance = Math.round(side === "right" ? box.right - width : -box.left);
				const previous = edges.get(side);
				if (distance > 1 && (!previous || distance > previous.distance || (distance === previous.distance && priority > previous.priority))) {
					edges.set(side, { node, distance, priority });
				}
			}
		}
		const clippedX = clips(style.overflowX) && node.scrollWidth > node.clientWidth + 1;
		const clippedY = clips(style.overflowY) && node.scrollHeight > node.clientHeight + 1;
		if ((!clippedX && !clippedY) || style.textOverflow === "ellipsis" || Number(style.webkitLineClamp) > 0) continue;
		if (Array.from(node.childNodes).some((child) => child.nodeType === Node.TEXT_NODE && child.textContent?.trim())) {
			findings.push(`${label(node).slice(0, 96)} may clip text ${clippedX ? "horizontally" : "vertically"}`);
		}
	}
	for (const [side, { node, distance }] of edges) {
		findings.unshift(`${label(node).slice(0, 96)} extends ${distance} px past the ${side} edge`);
	}
	return { overflow, findings: findings.slice(0, 8), truncated: truncated || findings.length > 8 };
}

function clips(value: string) {
	return value === "hidden" || value === "clip";
}
