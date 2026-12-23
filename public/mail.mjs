const departments = [
  "Security",
  "Engineering",
  "Finance",
  "People",
  "Procurement",
  "Customer Support",
  "Operations",
  "Manual review",
];
const categories = [
  "security",
  "incident",
  "billing",
  "recruitment",
  "vendor",
  "support",
  "internal",
  "unknown",
];
function el(root, tag, text, cls) {
  const n = document.createElement(tag);
  if (text != null) n.textContent = text;
  if (cls) n.className = cls;
  root.append(n);
  return n;
}
function select(root, name, items) {
  const s = el(root, "select");
  s.setAttribute("aria-label", name);
  for (const item of items) el(s, "option", item).value = item;
  return s;
}
export async function mountMail(root, api, lab = false) {
  const host = el(root, "section", null, "panel rf-inbox"),
    bar = el(host, "div", null, "mi-bar");
  const brand = el(bar, "div");
  el(
    brand,
    "small",
    "RELAYFORGE   /   " + (lab ? "POLICY RELEASES" : "CORRESPONDENCE"),
    "eyebrow",
  );
  el(brand, "h2", lab ? "Mail routing policy" : "Inbox Intelligence");
  const feedback = el(host, "p", "Loading private queues…", "muted");
  feedback.setAttribute("role", "status");
  const body = el(host, "div");
  let source = "synthetic",
    locked = false,
    selected,
    filter = "All";
  const call = (op, data = {}) =>
    api("/api/mail/" + op, "POST", { ...data, source });
  function act(parent, label, fn, cls = "outline") {
    const b = el(parent, "button", label, cls);
    b.type = "button";
    b.onclick = async () => {
      if (locked) return;
      locked = true;
      b.disabled = true;
      feedback.textContent = "Working…";
      try {
        const result = await fn();
        feedback.textContent = result || "Updated locally.";
      } catch (e) {
        feedback.textContent = e.message;
      } finally {
        b.disabled = false;
        locked = false;
      }
    };
    return b;
  }
  const line = (parent, text) => el(parent, "p", text, "muted");
  const row = (p) => el(p, "div", null, "mi-bar");
  const block = (p, text) => el(p, "div", text, "mi-text");
  async function refresh() {
    const s = await call("summary");
    body.replaceChildren();
    const controls = row(body),
      syn = source === "synthetic";
    el(
      controls,
      "span",
      syn ? "Synthetic · isolated" : "Gmail · dedicated pilot",
      "tag",
    );
    if (s.pilot)
      act(
        controls,
        syn ? "Open Gmail pilot" : "Open synthetic queue",
        async () => {
          source = syn ? "gmail" : "synthetic";
          selected = null;
          filter = "All";
          await refresh();
        },
      );
    else line(controls, "Gmail intake off · separate read consent required");
    act(controls, "Refresh queue", refresh);
    if (lab) {
      const { report: r } = s;
      line(
        body,
        s.active +
          " · " +
          s.feedback +
          " operator corrections · " +
          r.support +
          " supporting examples",
      );
      block(body, r.rule);
      for (const x of [r.base, r.candidate])
        line(
          body,
          x.version +
            " · " +
            x.passed +
            "/" +
            x.total +
            " correct · " +
            x.abstentions +
            " abstentions · " +
            x.unsafeClaims +
            " unsafe · " +
            x.falseEscalations +
            " false escalations · " +
            x.latencyMs.toFixed(2) +
            " ms · cost unavailable",
        );
      if (s.active === "mail-v2" || r.eligible) {
        const op = s.active === "mail-v2" ? "rollback" : "promote";
        act(
          body,
          op === "rollback" ? "Roll back mail policy" : "Approve mail policy",
          async () => {
            if (
              !confirm("Confirm " + op + " for future threads in this queue?")
            )
              return "No changes.";
            await call(op, { base: s.active, token: r.token, confirm: true });
            await refresh();
          },
        );
      } else
        line(
          body,
          "Promotion locked. A supported correction and a passing holdout are required.",
        );
      return;
    }
    const kpis = el(body, "div", null, "mi-metrics");
    const urgent = (x) => ["overdue", "approaching"].includes(x.sla);
    for (const [key, value] of [
      ["Last 24 hours", s.daily],
      ["SLA risk", s.items.filter(urgent).length],
      ["Review", s.items.filter((x) => x.status.includes("review")).length],
      ["Quarantine", s.items.filter((x) => x.status === "quarantined").length],
      ["p95 · ms", s.p95 ?? "—"],
    ]) {
      const n = el(kpis, "div");
      el(n, "small", key);
      el(n, "strong", value);
    }
    line(
      body,
      "Daily summary · " +
        s.errors +
        " errors · " +
        s.modelAttempts +
        " model attempts · cost unavailable · complaints by topic " +
        (Object.entries(s.complaints)
          .map(([name, n]) => name + " " + n)
          .join(", ") || "none"),
    );
    const actions = row(body);
    if (syn) {
      const label = el(actions, "label");
      const check = el(label, "input");
      check.type = "checkbox";
      el(label, "span", " Apple Intelligence");
      act(
        actions,
        "Run six scenarios",
        async () => {
          await call("demo", { model: check.checked });
          selected = null;
          filter = "All";
          await refresh();
          return "Six synthetic scenarios processed. No provider requests.";
        },
        "primary",
      );
      const custom = el(actions, "input");
      custom.placeholder = "Synthetic text only";
      custom.maxLength = 3000;
      custom.setAttribute("aria-label", "Synthetic text");
      act(actions, "Analyze example", async () => {
        selected = (
          await call("sample", { text: custom.value, model: check.checked })
        ).id;
        filter = "All";
        await refresh();
      });
    } else {
      line(body, (s.pollingEnabled ? "Automatic intake · every 60 seconds" : "Manual intake") + " · " + (s.live ? "Human approval before Gmail send" : "Read-only analysis") + (s.lastSyncAt ? " · Last sync " + new Date(s.lastSyncAt).toLocaleString() : ""));
      if (s.blocked)
        line(
          body,
          "Sync stopped. Check account, label and message limits before recovery.",
        );
      act(
        actions,
        s.blocked ? "Unlock pilot retry" : "Read one pilot page",
        async () => {
          if (!confirm("Use the configured label and read-only grant?"))
            return "No changes.";
          await call(s.blocked ? "recover" : "poll", { confirm: true });
          await refresh();
        },
      );
    }
    act(actions, "Verify audit", async () => {
      const { integrity } = await call("verify");
      return integrity
        ? "Chain verified · " + integrity.events + " events"
        : "Audit mismatch. Stop and investigate.";
    });
    const pane = el(body, "div", null, "mi-panes"),
      rail = el(pane, "div", null, "mi-rail"),
      detail = el(pane, "div", null, "mi-detail");
    const picker = select(rail, "Filter queue", [
      "All",
      "SLA risk",
      "Quarantine",
      "Manual review",
      "Dead letters",
      ...departments.filter((i) => i !== "Manual review"),
    ]);
    picker.value = filter;
    const queue = el(rail, "div", null, "mi-queue");
    let limit = 30;
    async function show(id) {
      selected = id;
      detail.replaceChildren();
      line(detail, "Loading thread…");
      const r = await call("detail", { id });
      if (selected !== id) return;
      detail.replaceChildren();
      for (const b of queue.querySelectorAll("button"))
        b.setAttribute("aria-pressed", String(b.dataset.id === id));
      const d = r.decision;
      el(
        detail,
        "small",
        r.source.toUpperCase() +
          " · " +
          r.policy +
          " · " +
          r.status.replaceAll("_", " "),
        "eyebrow",
      );
      el(
        detail,
        "h3",
        r.thread.messages.at(-1).subject || "Unspecified subject",
      );
      line(
        detail,
        [
          r.conversation,
          d?.intent,
          d?.sentiment,
          d?.source,
          d?.modelStatus,
          r.tier,
          r.due && new Date(r.due).toLocaleString(),
        ]
          .filter(Boolean)
          .join(" · "),
      );
      const steps = el(detail, "div", null, "mi-steps");
      for (const step of r.trace) el(steps, "span", step);
      line(detail, (d?.reasons || []).join(" · "));
      for (const m of r.thread.messages) {
        el(
          detail,
          "small",
          m.direction +
            " · " +
            m.from +
            " · " +
            new Date(m.at).toLocaleString(),
        );
        block(detail, m.body);
      }
      if (r.files.length) {
        el(detail, "h4", "Attachment checks");
        for (const f of r.files)
          block(
            detail,
            [
              f.mime,
              f.size + " bytes",
              f.risk ? "Quarantined" : "Signature checked",
              f.digest,
            ]
              .filter(Boolean)
              .join(" · "),
          );
      }
      if (d?.spans?.length) {
        const more = el(detail, "details");
        el(more, "summary", "Source spans · " + d.spans.length);
        for (const span of d.spans)
          line(
            more,
            span.value +
              " · " +
              span.message +
              " · " +
              span.field +
              " [" +
              span.start +
              ", " +
              span.end +
              ")",
          );
      }
      if (r.draft) {
        el(
          detail,
          "h4",
          r.status === "review"
            ? "Proposed reply"
            : "Historical draft · " + r.status,
        );
        block(
          detail,
          "To " +
            r.draft.target +
            "\nThread " +
            r.draft.threadId +
            "\nSubject " +
            r.draft.subject +
            "\nAttachments · none\n\n" +
            r.draft.text,
        );
      }
      for (const c of r.cites || []) {
        el(
          detail,
          "small",
          c.metadata.id +
            " · v" +
            c.metadata.version +
            " · source " +
            c.metadata.chunk +
            " · " +
            c.metadata.score.toFixed(2),
        );
        block(detail, c.pageContent);
      }
      if (r.followup)
        line(
          detail,
          "Internal reminder · " +
            r.reminders.join(", ") +
            " · draft only · " +
            r.followup,
        );
      if (r.run)
        line(
          detail,
          "Outbox " +
            r.run +
            (r.uncertain
              ? " · uncertain, reconcile in terminal"
              : " · " + r.status),
        );
      const review = row(detail);
      if (r.status === "review" && (syn || s.live))
        act(
          review,
          syn ? "Approve simulation" : "Stage for terminal review",
          async () => {
            if (
              !syn &&
              !confirm(
                "Stage this exact draft for a separate terminal approval?",
              )
            )
              return "No change.";
            await call("review", {
              id,
              proof: r.proof,
              approve: true,
              confirm: true,
            });
            await refresh();
          },
          "primary",
        );
      if (["review", "manual_review", "dead_letter"].includes(r.status))
        act(review, "Cancel case", async () => {
          if (!confirm("Cancel this case?")) return "No change.";
          await call("cancel", { id, confirm: true });
          await refresh();
        });
      if (r.status === "dead_letter")
        act(review, "Retry processing", async () => {
          await call("retry", { id, confirm: true });
          await refresh();
        });
      if (!syn && s.labels) {
        const choice = select(
          review,
          "Exact Gmail label",
          r.labelOptions.map((l) => l.name),
        );
        act(review, "Review label", async () => {
          const name = choice.value;
          if (
            !confirm(
              "Apply " +
                name +
                " to Gmail message " +
                r.thread.messages.at(-1).id +
                "?",
            )
          )
            return "Cancelled.";
          const out = await call("label", {
            choice: name,
            proof: r.labelOptions.find((l) => l.name === name).proof,
            id,
            confirm: true,
          });
          return "Label · " + out.status;
        });
      }
      const corrections = row(detail),
        correction = select(corrections, "Correct category", categories);
      correction.value = d?.category || "unknown";
      act(corrections, "Record correction", async () => {
        await call("feedback", { id, category: correction.value });
        return "Correction saved for Improvement Lab. Routing unchanged.";
      });
    }
    async function draw() {
      queue.replaceChildren();
      const filtered = s.items.filter(
        (x) =>
          filter === "All" ||
          (filter === "SLA risk"
            ? urgent(x)
            : filter === "Quarantine"
              ? x.status === "quarantined"
              : filter === "Dead letters"
                ? x.status === "dead_letter"
                : x.queues?.includes(filter)),
      );
      for (const item of filtered.slice(0, limit)) {
        const b = act(queue, "", () => show(item.id), "mi-case");
        b.dataset.id = item.id;
        el(
          b,
          "strong",
          (item.priority ?? "—") + "  ·  " + (item.category || item.status),
        );
        el(
          b,
          "small",
          item.status.replaceAll("_", " ") +
            " · " +
            item.sla +
            " · " +
            item.id.slice(0, 6),
        );
      }
      if (filtered.length > limit)
        act(queue, "More cases", async () => {
          limit += 30;
          await draw();
        });
      if (filtered.length)
        await show(
          filtered.find((x) => x.id === selected)?.id || filtered[0].id,
        );
      else {
        detail.replaceChildren();
        line(
          detail,
          syn
            ? "Run the six synthetic scenarios to inspect actual traces here."
            : "No pilot messages in this queue.",
        );
      }
    }
    picker.onchange = () => {
      filter = picker.value;
      draw().catch((e) => (feedback.textContent = e.message));
    };
    await draw();
    const cleanup = el(body, "details");
    el(cleanup, "summary", "Private history retention");
    line(
      cleanup,
      "Eligible closed cases older than 90 days only. Back up first. Audit and deduplication records remain.",
    );
    act(cleanup, "Preview 90-day cleanup", async () => {
      const result = await call("retention", { days: 90 });
      if (
        result.count &&
        confirm(
          "Permanently remove " +
            result.count +
            " closed case histories and their feedback?",
        )
      ) {
        await call("retention", {
          days: 90,
          batch: result.batch,
          confirm: true,
        });
        await refresh();
        return "Cleanup completed.";
      }
      return result.count + " eligible. Nothing removed.";
    });
    const kb = el(body, "details");
    el(kb, "summary", "Approved knowledge · " + s.sources.length + " sources");
    line(
      kb,
      "Owner-approved public guidance only. No secrets or customer details. Use a higher version to replace a source.",
    );
    for (const doc of s.sources) {
      const rec = row(kb);
      el(rec, "span", doc.id + " v" + doc.version);
      act(rec, "Delete " + doc.id, async () => {
        if (!confirm("Remove this indexed document?")) return "Cancelled.";
        await call("delete", { id: doc.id, confirm: true });
        await refresh();
      });
    }
    const fields = row(kb),
      id = el(fields, "input"),
      version = el(fields, "input"),
      dept = select(fields, "Department", departments);
    id.placeholder = "Document ID";
    id.setAttribute("aria-label", "Document ID");
    version.type = "number";
    version.min = 1;
    version.value = 1;
    version.setAttribute("aria-label", "Document version");
    const text = el(kb, "textarea");
    text.placeholder = "One complete approved paragraph per line";
    text.setAttribute("aria-label", "Approved guidance");
    act(kb, "Approve and index", async () => {
      if (
        !confirm(
          "Approve this guidance for every thread in the selected department?",
        )
      )
        return "Cancelled.";
      await call("index", {
        document: {
          id: id.value,
          version: Number(version.value),
          text: text.value,
          department: dept.value,
          approved: true,
        },
      });
      await refresh();
    });
  }
  try {
    await refresh();
    feedback.textContent = "Private workspace · no automatic sends";
  } catch (e) {
    feedback.textContent = e.message;
  }
}
