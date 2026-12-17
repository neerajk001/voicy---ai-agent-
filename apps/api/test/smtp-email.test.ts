import { describe, expect, it, vi } from 'vitest';

import { SmtpEmailProvider } from '../src/adapters/providers/smtp-email.js';

describe('SmtpEmailProvider', () => {
  it('sends the rendered plain-text message from the configured sender', async () => {
    const sendMail = vi.fn().mockResolvedValue({ messageId: 'message-1' });
    const provider = new SmtpEmailProvider(
      {
        host: 'smtp.example.test',
        port: 587,
        secure: false,
        user: 'smtp-user',
        password: 'test-password',
        from: 'appointments@example.test',
      },
      { sendMail } as never,
    );

    await provider.send({
      notificationId: 'notification-1',
      to: 'visitor@example.test',
      subject: 'Appointment confirmed',
      text: 'Your appointment is confirmed.',
    });

    expect(sendMail).toHaveBeenCalledWith({
      from: 'appointments@example.test',
      to: 'visitor@example.test',
      subject: 'Appointment confirmed',
      text: 'Your appointment is confirmed.',
      disableFileAccess: true,
      disableUrlAccess: true,
    });
  });

  it('propagates transport errors for the outbox retry policy', async () => {
    const provider = new SmtpEmailProvider(
      {
        host: 'smtp.example.test',
        port: 465,
        secure: true,
        user: 'smtp-user',
        password: 'test-password',
        from: 'appointments@example.test',
      },
      {
        sendMail: async () => {
          throw new Error('connection failed');
        },
      } as never,
    );

    await expect(
      provider.send({
        notificationId: 'notification-1',
        to: 'visitor@example.test',
        subject: 'Appointment confirmed',
        text: 'Your appointment is confirmed.',
      }),
    ).rejects.toThrow('connection failed');
  });
});
