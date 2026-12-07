import Link from "next/link";
import { notFound } from "next/navigation";
import { and, desc, eq, sql } from "drizzle-orm";
import { db, t } from "@/db";
import { byteSize, extractLinks, GMAIL_CLIP_BYTES, htmlProblems, personalise, relativeImages } from "@/domain/email-html";
import { campaignProblem, channelProblem, emailAudience, emailLists, smsAudience, type BatchResult } from "@/domain/marketing";
import { FormatSwitch } from "@/components/admin/format-switch";
import { can } from "@/lib/rbac";
import { requirePermission } from "@/lib/session";
import { getSettingFresh } from "@/lib/settings";
import { CampaignRunner } from "@/components/admin/campaign-runner";
import { ActionForm, ConfirmButton, TextArea, TextInput, Toggle } from "@/components/admin/form";
import { SmsCounter } from "@/components/admin/sms-counter";
import { Badge, Card, Notice, PageHeader, formatDateTime } from "@/components/admin/ui";
import { cancelCampaignAction, deleteCampaignAction, saveCampaignAction, sendBatchAction, sendCampaignTestAction, startCampaignAction } from "../actions";

export const metadata = { title: "Campaign" };

/**
 * The pasted email, shown in a sandboxed frame: no scripts, no access to the admin page, links
 * don't navigate. Unsubscribe points nowhere in the preview.
 */
function EmailPreview({ html }: { html: string }) {
  return (
    <iframe
      title="Email preview"
      sandbox=""
      srcDoc={personalise(html, "#unsubscribe-link-goes-here")}
      className="h-[820px] w-full rounded-lg border border-[#e2ddd5] bg-white"
    />
  );
}

export default async function CampaignPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePermission("marketing.view");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const c = await db.query.marketingCampaigns.findFirst({ where: eq(t.marketingCampaigns.id, id) });
  if (!c) notFound();
  const canSend = can(user.role, "marketing.send");
  const isEmail = c.channel === "email";
  const kind = isEmail ? "email" : "text message";

  const header = (
    <PageHeader
      title={c.name}
      description={
        <span className="inline-flex flex-wrap items-center gap-2">
          {isEmail ? "Email" : "Text message"} ·{" "}
          {c.status === "draft" ? <Badge>Draft</Badge> : c.status === "sending" ? <Badge tone="info">Sending</Badge> : c.status === "sent" ? <Badge tone="good">Sent</Badge> : <Badge tone="warn">Stopped</Badge>}
          {c.startedAt && <span className="text-xs">Started {formatDateTime(c.startedAt)}</span>}
        </span>
      }
      actions={
        <Link href="/admin/marketing" className="admin-btn admin-btn-secondary">
          Back to Marketing
        </Link>
      }
    />
  );

  /* ---------------------------------------------------------------- draft */
  if (c.status === "draft") {
    const [recipients, problem, twilio, lists] = await Promise.all([
      isEmail ? emailAudience(c.audience) : smsAudience(),
      channelProblem(c.channel),
      getSettingFresh("twilio"),
      isEmail ? emailLists() : null,
    ]);
    const notReady = campaignProblem(c);
    const ready = !notReady;
    const links = extractLinks(c.html);
    const htmlTodo = c.format === "html" ? htmlProblems(c.html) : [];
    const brokenImages = c.format === "html" ? relativeImages(c.html) : [];
    const aud = c.audience;
    const selectedSources = new Set(aud.contactSources ?? []);
    const selectedForms = new Set(aud.forms ?? []);

    const standardFields = (
      <>
        <TextArea
          name="body"
          label="Email text"
          defaultValue={c.body}
          rows={10}
          maxLength={10000}
          hint="Leave a blank line between paragraphs. Your business name, address and an unsubscribe link are added at the bottom."
        />
        <div className="grid gap-4 md:grid-cols-[1fr_2fr]">
          <TextInput name="ctaLabel" label="Button text (optional)" defaultValue={c.ctaLabel} maxLength={40} placeholder="Book a table" />
          <TextInput name="ctaUrl" label="Button link" defaultValue={c.ctaUrl} placeholder="https://hotrockhove.com/daisy" />
        </div>
      </>
    );

    const htmlFields = (
      <>
        <TextArea
          name="html"
          label="Paste your HTML email"
          defaultValue={c.html}
          rows={12}
          className="admin-input font-mono text-xs leading-relaxed"
          spellCheck={false}
          hint={
            <>
              Paste the whole file, from <code>&lt;!doctype html&gt;</code> to <code>&lt;/html&gt;</code>, then press Save to see its links and a preview. Put{" "}
              <code>{"{{unsubscribe_url}}"}</code> where the Unsubscribe link goes; if it&apos;s missing, a small unsubscribe footer is added for you. Images need full{" "}
              <code>https://</code> addresses (upload them under Media and copy the link).
            </>
          }
        />
        {c.html && (
          <div className="rounded-lg border border-[#e2ddd5] p-4">
            <h3 className="text-sm font-semibold">Links in this email</h3>
            <p className="mb-3 text-xs text-[#78736b]">
              Links already in your HTML are filled in; change any of them here. Empty ones (or placeholders like <code>{"{{offer_terms_url}}"}</code>) need a web address before
              you can send. The Unsubscribe link is filled in for each person automatically.
            </p>
            {links.length === 0 ? (
              <p className="text-sm text-[#6b665e]">No links found apart from Unsubscribe.</p>
            ) : (
              <div className="space-y-3">
                {links.map((l, n) => (
                  <TextInput
                    key={l.index}
                    name={`link_${l.index}`}
                    label={`${n + 1}. “${l.text}”`}
                    defaultValue={l.needsLink ? "" : l.href}
                    placeholder={l.needsLink ? "Needs a link: https://…" : "https://…"}
                    hint={l.needsLink ? (l.href && l.href !== "#" ? `Was ${l.href} in your file. Add the web address it should open.` : "Add the web address it should open.") : undefined}
                  />
                ))}
              </div>
            )}
          </div>
        )}
        {brokenImages.length > 0 && (
          <Notice>
            {brokenImages.length} image{brokenImages.length === 1 ? "" : "s"} won&apos;t load in inboxes because {brokenImages.length === 1 ? "it isn't" : "they aren't"} on a full
            https:// address: {brokenImages.slice(0, 3).join(", ")}
          </Notice>
        )}
        {c.html && byteSize(c.html) > GMAIL_CLIP_BYTES && (
          <Notice>This email is over 100 KB, so Gmail will cut it off and show “View entire message”. Removing unused code helps.</Notice>
        )}
      </>
    );

    const checkbox = (name: string, value: string, label: string, count: number, checked: boolean) => (
      <label key={`${name}-${value}`} className="flex cursor-pointer items-start gap-2.5 text-sm text-[#3a3733]">
        <input type="checkbox" name={name} value={value} defaultChecked={checked} className="mt-0.5 h-4 w-4 accent-[#1c1b19]" />
        <span>
          <span className="font-medium">{label}</span> <span className="text-xs text-[#78736b]">· {count}</span>
        </span>
      </label>
    );
    return (
      <>
        {header}
        {problem && (
          <div className="mb-4">
            <Notice>
              {problem}{" "}
              <Link href="/admin/connections" className="underline">
                Open Connections
              </Link>
            </Notice>
          </div>
        )}
        <div className="grid gap-6 xl:grid-cols-[1.5fr_1fr]">
          <Card title="Message">
            <ActionForm action={saveCampaignAction} disabled={!canSend} showCancel={false} compact>
              <input type="hidden" name="id" value={c.id} />
              <TextInput name="name" label="Campaign name (only you see this)" defaultValue={c.name} maxLength={120} required />
              {isEmail && <TextInput name="subject" label="Subject line" defaultValue={c.subject} maxLength={150} />}
              {isEmail ? (
                <FormatSwitch initial={c.format === "html" ? "html" : "standard"} standard={standardFields} html={htmlFields} />
              ) : (
                <>
                  <TextArea name="body" label="Text message" defaultValue={c.body} rows={4} maxLength={900} />
                  <SmsCounter field="body" optOut={twilio.optOutText} />
                </>
              )}
              <fieldset className="space-y-2">
                <legend className="mb-1 text-sm font-medium">Send to</legend>
                {lists ? (
                  <>
                    <Toggle
                      name="audienceAll"
                      label="Everyone on every list below"
                      hint="Includes lists added later. Each person gets it once, and anyone who unsubscribed is left out."
                      defaultChecked={aud.all}
                    />
                    <p className="pt-1 text-xs font-medium uppercase tracking-wide text-[#78736b]">Or choose lists</p>
                    {checkbox("audienceNewsletter", "on", lists.newsletter.label, lists.newsletter.count, !aud.all && aud.newsletter)}
                    {lists.forms.map((f) => checkbox("audienceForm", f.id, f.label, f.count, !aud.all && selectedForms.has(f.id)))}
                    {checkbox("audienceContacts", "on", lists.contacts.label, lists.contacts.count, !aud.all && aud.contacts)}
                    {lists.sources.length > 1 && (
                      <div className="ml-6 space-y-2 border-l border-[#e2ddd5] pl-4">
                        <p className="text-xs text-[#78736b]">…or only some uploaded lists:</p>
                        {lists.sources.map((s) => checkbox("audienceSource", s.id, s.label, s.count, !aud.all && !aud.contacts && selectedSources.has(s.id)))}
                      </div>
                    )}
                    <p className="pt-1 text-xs">
                      <Link href="/admin/marketing/contacts" className="underline">
                        Upload more contacts
                      </Link>{" "}
                      <span className="text-[#78736b]">(CSV file or pasted list). Save this campaign first so nothing is lost.</span>
                    </p>
                  </>
                ) : (
                  <Toggle name="audienceContacts" label="Contacts with a mobile number" defaultChecked={aud.contacts} />
                )}
              </fieldset>
            </ActionForm>
          </Card>

          <div className="space-y-6">
            <Card title="Recipients" description="People who unsubscribed anywhere are always left out, and nobody gets it twice.">
              <p className="text-3xl font-semibold tabular-nums">{recipients.length}</p>
              <p className="text-sm text-[#6b665e]">will receive this {kind} (based on the saved settings).</p>
            </Card>

            {canSend && !problem && (
              <Card title="Send a test" description="Saves nothing; uses the last saved version.">
                <ActionForm action={sendCampaignTestAction} submitLabel="Send test" showCancel={false} compact>
                  <input type="hidden" name="id" value={c.id} />
                  <TextInput name="to" label={isEmail ? "Email address" : "Mobile number"} type={isEmail ? "email" : "tel"} />
                </ActionForm>
              </Card>
            )}

            {canSend && (
              <Card title="Send">
                {ready && !problem && recipients.length > 0 ? (
                  <ConfirmButton
                    action={startCampaignAction}
                    hidden={{ id: c.id }}
                    label={`Send to ${recipients.length} ${recipients.length === 1 ? "person" : "people"}`}
                    confirmLabel="Yes, send now"
                    question={`Send this ${kind} to ${recipients.length} ${recipients.length === 1 ? "person" : "people"} now? This can't be undone.`}
                    className="admin-btn admin-btn-primary"
                  />
                ) : (
                  <p className="text-sm text-[#6b665e]">
                    {problem ? "Connect the service first." : notReady ? notReady : "Nobody is on the chosen list yet."}
                  </p>
                )}
                <div className="mt-4">
                  <ConfirmButton action={deleteCampaignAction} hidden={{ id: c.id }} label="Delete draft" question="Delete this draft?" className="admin-btn admin-btn-danger" />
                </div>
              </Card>
            )}
          </div>
        </div>
        {isEmail && c.format === "html" && c.html && (
          <div className="mt-6">
            <Card title="Preview" description="The saved version, as it will arrive. Save after changes to update it. Send yourself a test to check it in a real inbox.">
              {htmlTodo.length > 0 && (
                <div className="mb-4">
                  <Notice>
                    <span className="font-medium">Before you can send:</span>
                    <ul className="mt-1 list-disc pl-5">
                      {htmlTodo.map((p) => (
                        <li key={p}>{p}</li>
                      ))}
                    </ul>
                  </Notice>
                </div>
              )}
              <EmailPreview html={c.html} />
            </Card>
          </div>
        )}
      </>
    );
  }

  /* ------------------------------------------------- sending / sent / stopped */
  const [{ pending }] = await db
    .select({ pending: sql<number>`count(*)::int` })
    .from(t.marketingSends)
    .where(and(eq(t.marketingSends.campaignId, c.id), sql`${t.marketingSends.status} in ('pending','sending')`));
  const progress: BatchResult = { status: c.status, total: c.total, sent: c.sent, failed: c.failed, pending };
  const failures = await db
    .select({ recipient: t.marketingSends.recipient, error: t.marketingSends.error })
    .from(t.marketingSends)
    .where(and(eq(t.marketingSends.campaignId, c.id), eq(t.marketingSends.status, "failed")))
    .orderBy(desc(t.marketingSends.recipient))
    .limit(100);

  return (
    <>
      {header}
      <div className="grid gap-6 xl:grid-cols-[1.5fr_1fr]">
        <Card title={c.status === "sending" ? "Sending" : "Results"}>
          {c.status === "sending" && canSend ? (
            <CampaignRunner id={c.id} initial={progress} send={sendBatchAction} />
          ) : (
            <p className="text-sm">
              <strong>{c.sent}</strong> sent{c.failed ? <>, <strong>{c.failed}</strong> failed</> : null} of {c.total}
              {c.finishedAt && <span className="text-[#6b665e]"> · finished {formatDateTime(c.finishedAt)}</span>}
            </p>
          )}
          {c.status === "sending" && canSend && (
            <div className="mt-4">
              <ConfirmButton action={cancelCampaignAction} hidden={{ id: c.id }} label="Stop sending" confirmLabel="Yes, stop" question="Stop sending? People who haven't received it yet won't get it." className="admin-btn admin-btn-danger" />
            </div>
          )}
          {failures.length > 0 && (
            <div className="mt-6">
              <h3 className="mb-2 text-sm font-semibold">Couldn&apos;t be sent</h3>
              <ul className="space-y-1 text-xs">
                {failures.map((f) => (
                  <li key={f.recipient}>
                    <span className="font-medium">{f.recipient}</span> — <span className="text-[#6b665e]">{f.error}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Card>
        <Card title="Message">
          {isEmail && <p className="mb-2 text-sm font-semibold">{c.subject}</p>}
          {isEmail && c.format === "html" ? (
            <EmailPreview html={c.html} />
          ) : (
            <p className="whitespace-pre-line text-sm leading-relaxed text-[#3a3733]">{c.body}</p>
          )}
          {c.format !== "html" && c.ctaLabel && c.ctaUrl && (
            <p className="mt-3 text-sm">
              Button: <strong>{c.ctaLabel}</strong> → <span className="break-all text-[#6b665e]">{c.ctaUrl}</span>
            </p>
          )}
        </Card>
      </div>
    </>
  );
}
