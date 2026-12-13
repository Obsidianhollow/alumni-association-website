const IMAGEKIT_UPLOAD_URL = "https://upload.imagekit.io/api/v1/files/upload";
const IMAGEKIT_FILES_URL = "https://api.imagekit.io/v1/files";

const getAuthHeader = () => {
  const { IMAGEKIT_PRIVATE_KEY } = process.env;

  if (!IMAGEKIT_PRIVATE_KEY) {
    throw new Error("ImageKit configuration is missing.");
  }

  // Server-side calls: private key as Basic-auth username, empty password.
  return "Basic " + Buffer.from(`${IMAGEKIT_PRIVATE_KEY}:`).toString("base64");
};

// Never pass the client's original file name; callers build their own.
export const uploadToImageKit = async ({
  buffer,
  mimetype,
  fileName,
  folder,
  tags = [],
  errorMessage = "Unable to upload the file. Please try again.",
}) => {
  const form = new FormData();
  form.append("file", new Blob([buffer], { type: mimetype }), fileName);
  form.append("fileName", fileName);
  form.append("folder", folder);
  form.append("useUniqueFileName", "true");
  if (tags.length) form.append("tags", tags.join(","));

  const response = await fetch(IMAGEKIT_UPLOAD_URL, {
    method: "POST",
    headers: { Authorization: getAuthHeader() },
    body: form,
  });

  const result = await response.json().catch(() => ({}));

  if (!response.ok || !result.url || !result.fileId) {
    console.error("ImageKit upload error:", response.status, result);
    const error = new Error(errorMessage);
    error.statusCode = 502;
    throw error;
  }

  return { url: result.url, fileId: result.fileId };
};

// Best effort: a leftover file is harmless, so failures are only logged.
export const deleteFromImageKit = async (fileId) => {
  if (!fileId) return;

  try {
    const response = await fetch(
      `${IMAGEKIT_FILES_URL}/${encodeURIComponent(fileId)}`,
      { method: "DELETE", headers: { Authorization: getAuthHeader() } }
    );

    if (!response.ok && response.status !== 404) {
      console.error("ImageKit delete error:", response.status);
    }
  } catch (error) {
    console.error("ImageKit delete error:", error.message);
  }
};
