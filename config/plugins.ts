import type { Core } from '@strapi/strapi';

const allowedMediaTypes = [
  'image/*',
  'video/*',
  'audio/*',
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.*',
  'text/plain',
  'text/csv',
];

const deniedExecutableTypes = [
  'application/vnd.microsoft.portable-executable',
  'application/x-msdownload',
  'application/x-msdos-program',
  'application/x-executable',
  'application/x-dosexec',
  'application/x-sh',
  'text/x-shellscript',
  'application/x-mach-binary',
  'image/svg+xml',
];

const config = ({ env }: Core.Config.Shared.ConfigParams): Core.Config.Plugin => ({
  'users-permissions': {
    config: {
      jwtManagement: 'refresh',
      sessions: {
        httpOnly: true,
      },
    },
  },
  upload: {
    config: {
      sizeLimit: 5 * 1024 * 1024,
      // UPLOAD_PROVIDER=local keeps files in public/uploads (e.g. for a local `strapi transfer`
      // hop, so a scratch database never writes to or deletes from the shared S3 bucket).
      provider: env('UPLOAD_PROVIDER', 'aws-s3'),
      providerOptions: env('UPLOAD_PROVIDER', 'aws-s3') === 'local' ? {} : {
        s3Options: {
          credentials: {
            accessKeyId: env('AWS_ACCESS_KEY_ID'),
            secretAccessKey: env('AWS_SECRET_ACCESS_KEY'),
          },
          region: env('AWS_REGION'),
          params: {
            Bucket: env('AWS_BUCKET'),
            ACL: 'private',
            signedUrlExpires: 15 * 60,
          },
        },
      },
      actionOptions: {
        upload: {},
        uploadStream: {},
        delete: {},
      },
      security: {
        allowedTypes: allowedMediaTypes,
        deniedTypes: deniedExecutableTypes,
      },
    },
  },
  email: {
    config: {
      provider: 'nodemailer',
      providerOptions: {
        host: env('SMTP_HOST') || env('HOST_SMTP') || 'localhost',
        port: env.int('SMTP_PORT', 587),
        secure: env.bool('SMTP_SECURE', env.int('SMTP_PORT', 587) === 465),
        auth: {
          user: env('SMTP_USERNAME') || env('SMTP_USER') || env('SMTP_FROM_EMAIL') || env('FROM_EMAIL') || env('EMAIL_DEFAULT_FROM'),
          pass: env('SMTP_PASSWORD') || env('SMTP_PASS') || env('EMAIL_PASSWORD'),
        },
      },
      settings: {
        defaultFrom: env('SMTP_FROM_EMAIL') || env('FROM_EMAIL') || env('EMAIL_DEFAULT_FROM'),
        defaultReplyTo: env('SMTP_REPLY_TO') || env('SMTP_FROM_EMAIL') || env('FROM_EMAIL') || env('EMAIL_DEFAULT_FROM'),
      },
    },
  },
  'content-manager-organizer': {
    enabled: true,
  },
});

export default config;