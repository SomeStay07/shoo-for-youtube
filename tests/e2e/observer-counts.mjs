import { sleep } from "./harness.mjs";

export async function observerCounts(cdp, isolatedName = "Shoo for YouTube") {
  const contexts = [];
  const onCtx = (e) => contexts.push(e.context);
  cdp.on("Runtime.executionContextCreated", onCtx);
  await cdp.send("Runtime.enable");
  await sleep(300);
  cdp.off("Runtime.executionContextCreated", onCtx);
  await cdp.send("Runtime.disable").catch(() => {});
  const { frameTree } = await cdp.send("Page.getFrameTree");
  const top = frameTree.frame.id;
  const live = contexts.filter((c) => c.auxData?.frameId === top);
  const main = live.filter((c) => c.auxData.isDefault).pop();
  const iso = live.filter((c) => c.auxData.type === "isolated" && String(c.origin).startsWith("chrome-extension://") && c.name.startsWith(isolatedName)).pop();
  const count = async (ctx, proto) => {
    if (!ctx) return null;
    const r = await cdp.send("Runtime.evaluate", { expression: `${proto}.prototype`, contextId: ctx.id });
    if (!r.result?.objectId) return null;
    const q = await cdp.send("Runtime.queryObjects", { prototypeObjectId: r.result.objectId });
    const n = await cdp.send("Runtime.callFunctionOn", { objectId: q.objects.objectId, functionDeclaration: "function(){return this.length}", returnByValue: true });
    await cdp.send("Runtime.releaseObjectGroup", { objectGroup: "" }).catch(() => {});
    return n.result.value;
  };
  return {
    mainMO: await count(main, "MutationObserver"),
    shooMO: await count(iso, "MutationObserver"),
    shooRO: await count(iso, "ResizeObserver"),
    shooIO: await count(iso, "IntersectionObserver"),
    shooMap: await count(iso, "Map"),
    shooSet: await count(iso, "Set"),
    shooHTML: await count(iso, "HTMLElement"),
  };
}
