import { NextResponse } from "next/server";
import { ConvexHttpClient } from "convex/browser";
import { api } from "../../../../../convex/_generated/api";
import { notifyPetMembersOnWhatsApp } from "@/lib/whatsappNotifier";
import { checkPetPermission, resolveActorUserId } from "@/lib/routeAuth";

const convex = new ConvexHttpClient(
  process.env.NEXT_PUBLIC_CONVEX_URL ||
    "https://robust-bullfrog-290.convex.cloud"
);

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const petId = searchParams.get("petId");
  const userIdParam = searchParams.get("userId");

  try {
    if (!petId) {
      return NextResponse.json(
        { error: "petId é obrigatório." },
        { status: 400 }
      );
    }

    const { userId: effectiveUserId } = resolveActorUserId(request, userIdParam);
    const permCheck = effectiveUserId
      ? await checkPetPermission(
          convex,
          petId,
          effectiveUserId,
          "canViewPrivateVetNotes"
        )
      : { allowed: false };

    const notes = await convex.query(api.health.listClinicalNotes, {
      petId: petId as any,
      userId: effectiveUserId ? (effectiveUserId as any) : undefined,
    });

    return NextResponse.json({
      notes: notes || [],
      canViewPrivateVetNotes: permCheck.allowed,
      userCanViewPrivateVetNotes: permCheck.allowed,
    });
  } catch (error: any) {
    console.error("Clinical notes GET error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const {
      petId,
      authorId,
      content,
      visibility, // "ALL_TUTORS" | "PROFESSIONALS_ONLY"
      appointmentId,
    } = body;

    const { userId: effectiveAuthorId } = resolveActorUserId(request, authorId);

    if (!petId || !effectiveAuthorId || !content) {
      return NextResponse.json(
        { error: "petId, authorId e content são obrigatórios" },
        { status: 400 }
      );
    }

    const permCheck = await checkPetPermission(
      convex,
      String(petId),
      effectiveAuthorId,
      "canAddClinicalNotes"
    );
    if (!permCheck.allowed) {
      return NextResponse.json(
        { error: "Seu papel não possui permissão para adicionar notas clínicas." },
        { status: 403 }
      );
    }

    const noteId = await convex.mutation(api.health.recordClinicalNote, {
      petId: petId as any,
      authorId: effectiveAuthorId as any,
      content: content.trim(),
      visibility: visibility || "ALL_TUTORS",
      appointmentId: appointmentId || undefined,
    });

    if ((visibility || "ALL_TUTORS") !== "PROFESSIONALS_ONLY") {
      await notifyPetMembersOnWhatsApp({
        convex,
        petId: String(petId),
        actorUserId: String(effectiveAuthorId),
        category: "notes",
        summary: `📋 *Nova Nota Clínica no Prontuário:*\n"${content.trim()}"`,
      });
    }

    return NextResponse.json({ success: true, noteId });
  } catch (error: any) {
    console.error("Clinical notes POST error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const body = await request.json();
    const { noteId, userId, content, visibility } = body;

    if (!noteId || !content || !String(content).trim()) {
      return NextResponse.json(
        { error: "noteId e content são obrigatórios." },
        { status: 400 }
      );
    }

    await convex.mutation(api.health.updateClinicalNote, {
      noteId: noteId as any,
      userId: userId ? (userId as any) : undefined,
      content: String(content).trim(),
      visibility: visibility ? String(visibility) : undefined,
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error("Clinical notes PUT error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const noteId = searchParams.get("noteId");
    const userId = searchParams.get("userId");

    if (!noteId) {
      return NextResponse.json(
        { error: "noteId é obrigatório." },
        { status: 400 }
      );
    }

    await convex.mutation(api.health.deleteClinicalNote, {
      noteId: noteId as any,
      userId: userId ? (userId as any) : undefined,
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error("Clinical notes DELETE error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
