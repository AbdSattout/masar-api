import { t } from 'elysia';
import { getMediaFileById, getOrganizationBySlug } from '../db';
import { badRequest, notFound } from './common';
import { badRequestSchema, notFoundSchema } from './schemas';
import { join } from 'node:path';

const contentTypeMap: Record<string, string> = {
  image: 'image/webp',
  video: 'video/mp4',
  document: 'application/octet-stream',
};

export function mediaRoutes(app: any, options: { db: any }) {
  const { db } = options;

  app.get('/media/:mediaId', async ({ params, status }: any) => {
    const mediaId = Number(params.mediaId);
    if (!Number.isInteger(mediaId)) {
      return status(400, badRequest('Invalid media id'));
    }

    const mediaFile = getMediaFileById(db, mediaId);
    if (!mediaFile) {
      return status(404, notFound('Media file not found'));
    }

    const file = Bun.file(join('data', 'uploads', String(mediaId)));
    const exists = await file.exists();
    if (!exists) {
      return status(404, notFound('Media file not found'));
    }

    return new Response(file, {
      headers: { 'Content-Type': contentTypeMap[mediaFile.fileType] ?? 'application/octet-stream' },
    });
  }, {
    detail: { tags: ['media'], summary: 'Get media file', description: 'Serves a media file from the course library by its ID.' },
    response: { 200: t.Any({ description: 'The file content with the appropriate Content-Type header.' }), 400: badRequestSchema, 404: notFoundSchema },
  });

  app.get('/media/organizations/:organizationSlug/image', ({ params, status }: any) => {
    const organization = getOrganizationBySlug(db, params.organizationSlug);
    if (!organization) {
      return status(404, notFound('Organization not found'));
    }

    return new Response(null, {
      status: 302,
      headers: { Location: `/media/${organization.image}` },
    });
  }, {
    detail: { tags: ['media'], summary: 'Redirect to organization image', description: 'Redirects (302) to the organization image via /media/{id}.' },
    response: { 302: t.Any({ description: 'Redirect response with Location header set to /media/{organization.image}.' }), 404: notFoundSchema },
  });
}
