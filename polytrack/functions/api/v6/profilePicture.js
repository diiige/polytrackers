const MAX_TOKEN_LENGTH = 4096;
const MAX_PROFILE_PICTURE_BYTES = 2_000_000;

function json(data, status = 200) {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

function sniffPictureType(bytes) {
  const at = (offset, ...values) =>
    values.every((value, index) => bytes[offset + index] === value);

  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  if (at(0, 0xff, 0xd8, 0xff)) return "image/jpeg";
  if (at(0, 0x47, 0x49, 0x46, 0x38, 0x37, 0x61) ||
      at(0, 0x47, 0x49, 0x46, 0x38, 0x39, 0x61)) return "image/gif";
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return "image/webp";
  return null;
}

async function hashToken(token) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function onRequestPost(context) {
  let form;
  try {
    form = await context.request.formData();
  } catch {
    return json({ error: "Invalid multipart form data" }, 400);
  }

  const userToken = form.get("userToken");
  const file = form.get("picture");
  if (typeof userToken !== "string" || userToken.length < 1 ||
      userToken.length > MAX_TOKEN_LENGTH || !file || typeof file.arrayBuffer !== "function") {
    return json({ error: "Invalid profile picture" }, 400);
  }
  if (file.size < 1 || file.size > MAX_PROFILE_PICTURE_BYTES) {
    return json({ error: "Profile picture must be 2 MB or smaller" }, 400);
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const contentType = sniffPictureType(bytes);
  if (!contentType) {
    return json({ error: "Profile picture must be PNG, JPEG, GIF or WebP" }, 400);
  }

  const userId = await hashToken(userToken);
  await context.env.DB.prepare(
    `INSERT INTO profile_pictures (user_id, content_type, data, updated_at)
     VALUES (?, ?, ?, CURRENT_TIMESTAMP)
     ON CONFLICT(user_id) DO UPDATE SET
       content_type = excluded.content_type,
       data = excluded.data,
       updated_at = CURRENT_TIMESTAMP`,
  ).bind(userId, contentType, bytes).run();

  return json({ userId, url: `/api/v6/profilePicture?userId=${userId}` });
}

export async function onRequestGet(context) {
  const userId = new URL(context.request.url).searchParams.get("userId");
  if (!userId || !/^[0-9a-f]{64}$/.test(userId)) {
    return json({ error: "Invalid user id" }, 400);
  }

  const row = await context.env.DB.prepare(
    "SELECT content_type, data FROM profile_pictures WHERE user_id = ?",
  ).bind(userId).first();
  if (!row) return json({ error: "Not found" }, 404);

  return new Response(row.data, {
    status: 200,
    headers: {
      "Content-Type": row.content_type,
      "Cache-Control": "public, max-age=3600",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
