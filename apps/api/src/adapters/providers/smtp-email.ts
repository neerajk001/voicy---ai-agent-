import nodemailer, { type Transporter } from 'nodemailer';

import type { EmailMessage, EmailProvider } from '../repositories/appointment-notifications.js';

export interface SmtpEmailProviderOptions {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  password: string;
  from: string;
}

type SmtpTransport = Pick<Transporter, 'sendMail'>;

export class SmtpEmailProvider implements EmailProvider {
  private readonly transport: SmtpTransport;
  private readonly from: string;

  constructor(options: SmtpEmailProviderOptions, transport?: SmtpTransport) {
    this.from = options.from;
    this.transport =
      transport ??
      nodemailer.createTransport({
        host: options.host,
        port: options.port,
        secure: options.secure,
        requireTLS: !options.secure,
        auth: { user: options.user, pass: options.password },
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 15_000,
      });
  }

  async send(message: EmailMessage): Promise<void> {
    await this.transport.sendMail({
      from: this.from,
      to: message.to,
      subject: message.subject,
      text: message.text,
      disableFileAccess: true,
      disableUrlAccess: true,
    });
  }
}
