import type { AgentConfig, BusinessHour } from '@voice/contracts';

export interface AgentTemplate {
  id: 'salon' | 'studio' | 'tutor';
  name: string;
  description: string;
  agentName: string;
  config: AgentConfig;
}

const weekdayHours: BusinessHour[] = [
  { day: 'Monday', open: '09:00', close: '18:00', closed: false },
  { day: 'Tuesday', open: '09:00', close: '18:00', closed: false },
  { day: 'Wednesday', open: '09:00', close: '18:00', closed: false },
  { day: 'Thursday', open: '09:00', close: '18:00', closed: false },
  { day: 'Friday', open: '09:00', close: '18:00', closed: false },
  { day: 'Saturday', open: '10:00', close: '16:00', closed: false },
  { day: 'Sunday', open: '09:00', close: '09:00', closed: true },
];

export const agentTemplates: AgentTemplate[] = [
  {
    id: 'salon',
    name: 'Salon',
    description: 'Appointments, services, pricing, and opening hours.',
    agentName: 'Salon receptionist',
    config: {
      schemaVersion: 1,
      businessName: 'Your salon',
      systemPrompt:
        'Welcome visitors warmly, answer questions about services and pricing, and help them choose an appointment time. Never invent availability or prices.',
      timezone: 'Asia/Kolkata',
      language: 'en',
      voicePreference: null,
      openingInfo: 'Monday–Friday 9:00 AM–6:00 PM; Saturday 10:00 AM–4:00 PM; Sunday closed.',
      contactInfo: '',
      faqs: [
        {
          question: 'Do you take walk-ins?',
          answer: 'Walk-ins are welcome when a stylist is available.',
        },
      ],
      bookingEnabled: true,
      businessProfile: {
        location: '',
        services: [
          {
            name: 'Haircut and styling',
            description: 'A consultation, cut, and finish tailored to your style.',
            price: '',
            durationMinutes: 45,
          },
        ],
        hours: weekdayHours,
        bookingPolicy: 'Ask for the visitor name and confirm the exact slot before booking.',
      },
    },
  },
  {
    id: 'studio',
    name: 'Photography studio',
    description: 'Sessions, packages, availability, and directions.',
    agentName: 'Studio receptionist',
    config: {
      schemaVersion: 1,
      businessName: 'Your photography studio',
      systemPrompt:
        'Help visitors understand photography sessions and packages, answer practical questions, and guide them toward booking a consultation.',
      timezone: 'Asia/Kolkata',
      language: 'en',
      voicePreference: null,
      openingInfo: 'Monday–Saturday 10:00 AM–6:00 PM; Sunday by appointment.',
      contactInfo: '',
      faqs: [
        {
          question: 'What should I bring?',
          answer: 'Bring any reference images or wardrobe changes you would like to use.',
        },
      ],
      bookingEnabled: true,
      businessProfile: {
        location: '',
        services: [
          {
            name: 'Portrait session',
            description: 'A guided portrait session with edited digital images.',
            price: '',
            durationMinutes: 60,
          },
        ],
        hours: weekdayHours,
        bookingPolicy: 'Offer a consultation slot before confirming a full session.',
      },
    },
  },
  {
    id: 'tutor',
    name: 'Tutoring',
    description: 'Subjects, lesson formats, availability, and enrolment questions.',
    agentName: 'Tutor receptionist',
    config: {
      schemaVersion: 1,
      businessName: 'Your tutoring service',
      systemPrompt:
        'Answer questions about subjects, lesson formats, and availability. Ask what the learner needs before recommending a lesson.',
      timezone: 'Asia/Kolkata',
      language: 'en',
      voicePreference: null,
      openingInfo: 'Monday–Friday 3:00 PM–8:00 PM; Saturday 10:00 AM–2:00 PM.',
      contactInfo: '',
      faqs: [
        {
          question: 'Do you offer a trial lesson?',
          answer: 'Yes. Offer a short introductory lesson when availability allows.',
        },
      ],
      bookingEnabled: true,
      businessProfile: {
        location: '',
        services: [
          {
            name: 'One-to-one lesson',
            description: 'A focused lesson built around the learner’s goals.',
            price: '',
            durationMinutes: 60,
          },
        ],
        hours: weekdayHours,
        bookingPolicy: 'Ask for the learner name, subject, and preferred slot before booking.',
      },
    },
  },
];
