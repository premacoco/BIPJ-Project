import { randomUUID } from 'node:crypto';

export const evidenceBodyLimit = 370000;

export function createClaimEvidence() {
  const images = new Map();
  const uploadedBytes = new Map();

  function upload(organisationId, data) {
    if (typeof data !== 'string' || data.length > evidenceBodyLimit || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) {
      return { status: 400, error: 'Choose a supported image with a preview under 260 KB.' };
    }
    const bytes = Buffer.from(data, 'base64');
    if (bytes.length < 5 || bytes.length > 260000 || bytes[0] !== 255 || bytes[1] !== 216 || bytes[2] !== 255 ||
        bytes.at(-2) !== 255 || bytes.at(-1) !== 217) {
      return { status: 400, error: 'The photo preview could not be read. Choose another image.' };
    }
    const total = (uploadedBytes.get(organisationId) ?? 0) + bytes.length;
    if (total > 8 * 1024 * 1024) return { status: 413, error: 'This workspace has reached its preview image limit.' };
    const id = randomUUID();
    images.set(id, { organisationId, bytes });
    uploadedBytes.set(organisationId, total);
    return { status: 201, id };
  }

  function isOwned(organisationId, id) {
    const image = images.get(id);
    return Boolean(image && image.organisationId === organisationId);
  }

  return { upload, isOwned, get: id => images.get(id)?.bytes };
}
