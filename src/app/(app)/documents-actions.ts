"use server";

import { isDocumentCategory } from "@/lib/documents/categories";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { getMemberships, requireUser } from "@/lib/auth/session";
import { can } from "@/lib/orgs/roles";
import { audit } from "@/lib/audit";
import { logger } from "@/lib/logger";
import {
  documentType,
  ExtractError,
  extractDocumentText,
  MAX_DOCUMENT_BYTES,
} from "@/lib/documents/extract";

export type DocumentResult = { ok: boolean; message: string } | undefined;

async function requireDocumentsPermission(orgId: string) {
  const user = await requireUser();
  const membership = (await getMemberships()).find(
    (m) => m.organization.id === orgId,
  );
  if (!membership || !can(membership.role, "documents.manage"))
    throw new Error("You don't have permission to manage reference documents.");
  return { user, org: membership.organization };
}

const uuid = z.string().uuid();

/** Upload a reference document: its text is extracted now and kept for scoring. */
export async function uploadReferenceDocument(
  _prev: DocumentResult,
  formData: FormData,
): Promise<DocumentResult> {
  const orgId = formData.get("orgId");
  const file = formData.get("file");
  const rawTitle = String(formData.get("title") ?? "").trim();
  const rawCategory = formData.get("category");
  const category = isDocumentCategory(rawCategory) ? rawCategory : "sop";
  if (typeof orgId !== "string" || !uuid.safeParse(orgId).success)
    return { ok: false, message: "Invalid organization." };
  if (!(file instanceof File) || file.size === 0)
    return { ok: false, message: "Choose a file to upload." };

  let ctx;
  try {
    ctx = await requireDocumentsPermission(orgId);
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }

  const type = documentType(file.name);
  if (!type)
    return {
      ok: false,
      message: "Upload a PDF, Word (.docx), Excel (.xlsx), CSV or text file.",
    };
  if (file.size > MAX_DOCUMENT_BYTES)
    return { ok: false, message: "Files can be up to 4 MB." };

  let extracted;
  try {
    extracted = await extractDocumentText(
      type,
      new Uint8Array(await file.arrayBuffer()),
    );
  } catch (e) {
    if (e instanceof ExtractError) return { ok: false, message: e.message };
    logger.error("reference document extraction failed", {
      orgId,
      type,
      error: String(e),
    });
    return { ok: false, message: "This file couldn't be read." };
  }

  const title = (rawTitle || file.name.replace(/\.[^.]+$/, "")).slice(0, 200);
  const { data, error } = await createAdminClient()
    .from("reference_documents")
    .insert({
      org_id: orgId,
      title,
      file_name: file.name.slice(0, 255),
      file_type: type,
      size_bytes: file.size,
      content: extracted.text,
      char_count: extracted.text.length,
      uploaded_by: ctx.user.id,
      category,
    })
    .select("id")
    .single();
  if (error || !data)
    return { ok: false, message: "We couldn't save the document. Try again." };

  await audit({
    action: "reference_document.uploaded",
    actorId: ctx.user.id,
    orgId,
    entityType: "reference_document",
    entityId: data.id,
    metadata: { file_type: type, chars: extracted.text.length, category },
  });
  revalidatePath(`/app/${ctx.org.slug}/scorecards`);
  return {
    ok: true,
    message: extracted.truncated
      ? `${title} added. It is long, so only the first 60,000 characters are used.`
      : `${title} added. It will be used when calls are scored.`,
  };
}

/** Turn a document on or off for scoring. */
export async function setReferenceDocumentActive(
  id: string,
  active: boolean,
): Promise<{ ok: boolean; message: string }> {
  return changeDocument(
    id,
    async (admin, orgId) => {
      const { error } = await admin
        .from("reference_documents")
        .update({ active, updated_at: new Date().toISOString() })
        .eq("id", id)
        .eq("org_id", orgId);
      return error ? "We couldn't update the document." : null;
    },
    active ? "reference_document.enabled" : "reference_document.disabled",
    active ? "Used for scoring." : "No longer used for scoring.",
  );
}

export async function deleteReferenceDocument(
  id: string,
): Promise<{ ok: boolean; message: string }> {
  return changeDocument(
    id,
    async (admin, orgId) => {
      const { error } = await admin
        .from("reference_documents")
        .delete()
        .eq("id", id)
        .eq("org_id", orgId);
      return error ? "We couldn't delete the document." : null;
    },
    "reference_document.deleted",
    "Document deleted.",
  );
}

async function changeDocument(
  id: string,
  apply: (
    admin: ReturnType<typeof createAdminClient>,
    orgId: string,
  ) => Promise<string | null>,
  action: string,
  success: string,
): Promise<{ ok: boolean; message: string }> {
  if (!uuid.safeParse(id).success)
    return { ok: false, message: "Invalid document." };
  const admin = createAdminClient();
  const { data: doc } = await admin
    .from("reference_documents")
    .select("id, org_id")
    .eq("id", id)
    .maybeSingle();
  if (!doc) return { ok: false, message: "Document not found." };
  let ctx;
  try {
    ctx = await requireDocumentsPermission(doc.org_id);
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }
  const failure = await apply(admin, doc.org_id);
  if (failure) return { ok: false, message: failure };
  await audit({
    action,
    actorId: ctx.user.id,
    orgId: doc.org_id,
    entityType: "reference_document",
    entityId: id,
  });
  revalidatePath(`/app/${ctx.org.slug}/scorecards`);
  return { ok: true, message: success };
}
