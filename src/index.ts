import crypto from 'crypto';
import { Core } from '@strapi/strapi';
import fs from 'fs';
import path from 'path';
import { seedContentPages } from './seed/content-pages';
import { seedDifferenceBoxes } from './seed/difference-boxes';
import { registerAdminLoginOtp } from './utils/admin-login-otp';

/**
 * Parser to extract branch records from the frontend TypeScript data file.
 */
function parseBranches(content: string) {
  const branches: any[] = [];
  const matches = content.match(/\{[\s\S]*?\}/g);
  if (matches) {
    for (const match of matches) {
      if (!match.includes('id:') || !match.includes('name:')) continue;
      
      const getVal = (key: string) => {
        const regex = new RegExp(`${key}:\\s*['"\`]([^'"\`]+)['"\`]`);
        const m = match.match(regex);
        return m ? m[1] : '';
      };
      
      const getNum = (key: string) => {
        const regex = new RegExp(`${key}:\\s*([0-9.-]+)`);
        const m = match.match(regex);
        return m ? parseFloat(m[1]) : 0;
      };

      branches.push({
        name: getVal('name'),
        url: getVal('url'),
        address: getVal('address'),
        city: getVal('city'),
        pincode: getVal('pincode'),
        stateName: getVal('state'),
        timing: getVal('timing'),
        lat: getNum('lat'),
        lng: getNum('lng')
      });
    }
  }
  return branches;
}

/**
 * HTML escape helper to prevent injection in email templates
 */
function escapeHtml(text: string): string {
  const map: Record<string, string> = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#039;',
  };
  return text.replace(/[&<>"']/g, (m) => map[m]);
}

const KNOWN_PLACEHOLDER_SECRETS = new Set([
  'your_shared_secret',
  'mgp_dev_internal_secret_2026',
  'your_super_secret_random_string123',
]);

// Defense in depth: a real random hex/base64 secret cannot plausibly contain
// these words, so this heuristic catches placeholders we haven't enumerated above.
const PLACEHOLDER_SECRET_PATTERN = /your[-_]?|placeholder|changeme|example|random[-_]?string/i;

export default {
  register() {
    if (process.env.NODE_ENV === 'production') {
      const requiredSecrets = [
        'APP_KEYS', 'API_TOKEN_SALT', 'ADMIN_JWT_SECRET', 'TRANSFER_TOKEN_SALT',
        'ENCRYPTION_KEY', 'DATABASE_PASSWORD', 'AWS_ACCESS_KEY_ID',
        'AWS_SECRET_ACCESS_KEY', 'AWS_REGION', 'AWS_BUCKET', 'SMTP_HOST',
        'SMTP_PASSWORD', 'PINNACLE_API_URL', 'PINNACLE_ACCESS_KEY', 'CRM_AUTH_URL',
        'CRM_USERNAME', 'CRM_PASSWORD', 'CRM_BASE_URL', 'OTP_SALT',
        'ADMIN_PUBLIC_URL'
      ];
      const missing = requiredSecrets.filter(s => !process.env[s]);
      if (missing.length > 0) {
        throw new Error(`Missing required production secrets: ${missing.join(', ')}`);
      }

      const internalSecret = process.env.INTERNAL_API_SECRET;
      if (!internalSecret) {
        throw new Error('INTERNAL_API_SECRET is not set.');
      }
      if (internalSecret.length < 32) {
        throw new Error('INTERNAL_API_SECRET is too short (must be at least 32 characters).');
      }
      if (KNOWN_PLACEHOLDER_SECRETS.has(internalSecret) || PLACEHOLDER_SECRET_PATTERN.test(internalSecret)) {
        throw new Error('INTERNAL_API_SECRET is still set to a known placeholder value. Rotate it before starting in production.');
      }

      // Not fatal (applications are still saved), but HR gets no alert for new applications.
      if (!process.env.HR_NOTIFICATION_EMAIL) {
        console.warn('[startup] HR_NOTIFICATION_EMAIL is not set: HR will NOT be emailed about new job applications.');
      }
    }
  },

  async bootstrap({ strapi }: { strapi: Core.Strapi }) {
    // Email OTP second factor for the admin panel login (config/admin-otp.ts)
    registerAdminLoginOtp(strapi);

    // 0. Configure Koa trusted proxy count
    if (strapi.server && strapi.server.app) {
      const proxyCount = parseInt(process.env.TRUSTED_PROXY_COUNT || '1', 10);
      strapi.server.app.maxIpsCount = proxyCount;
    }

    // 1. Seed Homepage Single Type
    const homepageUid = 'api::homepage.homepage';
    const defaultHomeVideos = [
      { code: 'hi', label: 'हिंदी', videoUrl: '/videos/goldpoint-hindi.mp4' },
      { code: 'ml', label: 'മലയാളം', videoUrl: '/videos/goldpoint-malayalam.mp4' },
      { code: 'ta', label: 'தமிழ்', videoUrl: '/videos/goldpoint-tamil.mp4' },
      { code: 'kn', label: 'ಕನ್ನಡ', videoUrl: '/videos/goldpoint-kannada.mp4' },
      { code: 'en', label: 'EN' },
      { code: 'te', label: 'తెలుగు' },
      { code: 'mr', label: 'मराठी' },
      { code: 'bn', label: 'বাংলা' }
    ];
    const defaultHomepageData = {
      estimateGoldHeading: 'Estimate The Value Of',
      estimateGoldHeadingHighlight: 'Your Gold',
      estimateGoldNote: 'Final Value may vary based on physical verification',
      vanHeadingLight: 'We Bring the',
      vanHeadingBold: 'Branch to You',
      vanDescription: "Can't visit us? Our Mobile Van carries the full GoldPoint setup — XRF machines, precision balances, real-time rates — directly to your home or office.",
      vanButtonLabel: 'Book a Van Visit',
      seoTitle: 'Sell Gold For Cash | Online Gold Valuation | Gold Point',
      seoDescription: 'Get the True Market Value of your old, unused or pledged gold through a transparent process conducted entirely in front of you.',
      homeVideos: defaultHomeVideos,
      heroArcLabel1: 'Get the *Fair Value*\nfor your gold',
      heroArcLabel2: '*Transparent*\nGold evaluation\nprocess',
      heroArcLabel3: '*Instant Payment*\nafter valuation',
      processHeading: 'Gold Selling',
      processHeadingHighlight: 'Process',
      processStepLabel: 'Step',
      diffHeading: 'Why Choose',
      diffHeadingHighlight: 'Gold Point',
      diffSubtitle: "India's First National Level Organised Gold Buyer",
      feedbackHeading: 'What do our customers say about us?',
      faqHeading: 'Asked Questions',
      faqHeadingHighlight: 'Frequently',
      faqReadMoreLabel: 'Read More FAQs',
      faqViewLessLabel: 'View Less FAQs',
      recentPostsHeading: 'Our',
      recentPostsHeadingHighlight: 'Recent',
      recentPostsHeadingSuffix: 'Posts',
      recentPostsEmptyText: 'No recent posts available.',
      recentPostsReadMoreLabel: 'Read More',
      vanFeatures: [
        { text: 'XRF Testing at Your Door' },
        { text: 'Precise Weighing' },
        { text: 'Instant Payment' }
      ]
    };

    const homepageExisting = await strapi.documents(homepageUid).findFirst();
    if (!homepageExisting) {
      strapi.log.info('Seeding Homepage single type...');
      await strapi.documents(homepageUid).create({ data: defaultHomepageData });
    } else {
      const fullHomepage = await strapi.documents(homepageUid).findFirst({ populate: ['homeVideos', 'vanFeatures'] });
      const hpPatch: any = {};
      if (!fullHomepage?.homeVideos || (Array.isArray(fullHomepage.homeVideos) && fullHomepage.homeVideos.length === 0)) {
        hpPatch.homeVideos = defaultHomeVideos;
      }
      if (!homepageExisting.heroArcLabel1) hpPatch.heroArcLabel1 = defaultHomepageData.heroArcLabel1;
      if (!homepageExisting.heroArcLabel2) hpPatch.heroArcLabel2 = defaultHomepageData.heroArcLabel2;
      if (!homepageExisting.heroArcLabel3) hpPatch.heroArcLabel3 = defaultHomepageData.heroArcLabel3;
      if (!homepageExisting.processHeading) hpPatch.processHeading = defaultHomepageData.processHeading;
      if (!homepageExisting.processHeadingHighlight) hpPatch.processHeadingHighlight = defaultHomepageData.processHeadingHighlight;
      if (!homepageExisting.processStepLabel) hpPatch.processStepLabel = defaultHomepageData.processStepLabel;
      if (!homepageExisting.diffHeading) hpPatch.diffHeading = defaultHomepageData.diffHeading;
      if (!homepageExisting.diffHeadingHighlight) hpPatch.diffHeadingHighlight = defaultHomepageData.diffHeadingHighlight;
      if (!homepageExisting.diffSubtitle) hpPatch.diffSubtitle = defaultHomepageData.diffSubtitle;
      if (!homepageExisting.feedbackHeading) hpPatch.feedbackHeading = defaultHomepageData.feedbackHeading;
      if (!homepageExisting.faqHeading) hpPatch.faqHeading = defaultHomepageData.faqHeading;
      if (!homepageExisting.faqHeadingHighlight) hpPatch.faqHeadingHighlight = defaultHomepageData.faqHeadingHighlight;
      if (!homepageExisting.faqReadMoreLabel) hpPatch.faqReadMoreLabel = defaultHomepageData.faqReadMoreLabel;
      if (!homepageExisting.faqViewLessLabel) hpPatch.faqViewLessLabel = defaultHomepageData.faqViewLessLabel;
      if (!homepageExisting.recentPostsHeading) hpPatch.recentPostsHeading = defaultHomepageData.recentPostsHeading;
      if (!homepageExisting.recentPostsHeadingHighlight) hpPatch.recentPostsHeadingHighlight = defaultHomepageData.recentPostsHeadingHighlight;
      if (!homepageExisting.recentPostsHeadingSuffix) hpPatch.recentPostsHeadingSuffix = defaultHomepageData.recentPostsHeadingSuffix;
      if (!homepageExisting.recentPostsEmptyText) hpPatch.recentPostsEmptyText = defaultHomepageData.recentPostsEmptyText;
      if (!homepageExisting.recentPostsReadMoreLabel) hpPatch.recentPostsReadMoreLabel = defaultHomepageData.recentPostsReadMoreLabel;
      if (!fullHomepage?.vanFeatures || fullHomepage.vanFeatures.length === 0) hpPatch.vanFeatures = defaultHomepageData.vanFeatures;

      if (Object.keys(hpPatch).length > 0) {
        strapi.log.info('Updating Homepage with missing default fields and labels...');
        await strapi.documents(homepageUid).update({
          documentId: homepageExisting.documentId,
          data: hpPatch
        });
      }
    }

    // 2. Seed Hero Slides
    const heroSlideUid = 'api::hero-slide.hero-slide';
    const defaultHeroSlides = [
      {
        order: 1,
        variant: 'standard' as const,
        heroText: 'Sell Your Gold. Get Cash Today.',
        heroSubtext: 'Get the fair value of your gold through a transparent and reliable process, conducted entirely in front of you.',
        slideLink: '#branches',
        button1: { enabled: true, label: 'Find Nearest Branch', link: '#branches' },
        button2: { enabled: true, label: 'See how it works', link: '#gold-sell-process' }
      },
      {
        order: 2,
        variant: 'scientific' as const,
        heroText: 'Get 100% Value for Your Gold. Safe, Transparent & Scientific.',
        heroSubtext: 'Sell your gold with complete peace of mind. We use advanced XRF machines for purity testing right in front of you, ensuring you get the exact market rate.',
        slideLink: '#branches',
        button1: { enabled: true, label: 'Locate Nearest Branch', link: '#branches' },
        button2: { enabled: true, label: 'Check Gold Purity', link: '#gold-value-form' }
      },
      {
        order: 3,
        variant: 'recycling' as const,
        heroText: 'Recycle Your Gold. Protect Nature, Empower the Nation',
        heroSubtext: 'Helping Nature by reducing mining for extracting gold, helping government through reducing Current Account Deficit, and 100% transparent process.',
        slideLink: '#branches',
        button1: { enabled: true, label: 'Locate Nearest Branch', link: '#branches' },
        button2: { enabled: true, label: 'Our Transparent Process', link: '#gold-sell-process' },
        features: [
          { title: 'Helping Government', tag: 'Economic Growth', desc: 'Helping government through reducing Current Account Deficit by importing less gold from International market.', iconType: 'economy' as const, link: '/blog/how-gold-rate-fluctuation-affect-the-indian-economy' },
          { title: 'Transparent Process', tag: '100% Transparent', desc: 'Advanced German XRF purity testing right in front of you.', iconType: 'trust' as const, link: '/blog/how-muthoot-gold-point-ensures-the-purity-of-your-gold' },
          { title: 'Helping Nature', tag: 'Eco Conservation', desc: 'Helping Nature by reducing the mining for extracting gold from the gold mines.', iconType: 'nature' as const, link: '/blog/the-environmental-impact-of-gold-mining-vs-gold-recycling' }
        ]
      }
    ];
    // Top up missing slides by position so slides added later (e.g. the 3rd) reach existing databases
    const heroSlidesCount = await strapi.documents(heroSlideUid).count({});
    if (heroSlidesCount < defaultHeroSlides.length) {
      strapi.log.info(`Seeding ${defaultHeroSlides.length - heroSlidesCount} missing Hero Slide(s)...`);
      for (const slide of defaultHeroSlides.slice(heroSlidesCount)) {
        await strapi.documents(heroSlideUid).create({ data: slide });
      }
    }
    // Repair slides that exist but were seeded incomplete (no order/variant, blank heading/subtext,
    // missing feature cards or card links, or the retired "100% Scientific" tag) without touching
    // content an editor has filled in. Slides without a variant get the default for their position.
    const existingHeroSlides = await strapi.documents(heroSlideUid).findMany({
      sort: 'id:asc',
      populate: ['features', 'button1', 'button2'],
    }) as any[];
    const usedVariants = new Set(existingHeroSlides.map((s) => s.variant).filter(Boolean));
    const usedOrders = new Set(existingHeroSlides.map((s) => s.order).filter((o) => o != null));
    for (const [i, existing] of existingHeroSlides.entries()) {
      const patch: Record<string, unknown> = {};
      let variant = existing.variant;
      if (!variant) {
        const positional = defaultHeroSlides[i]?.variant;
        if (positional && !usedVariants.has(positional)) {
          variant = positional;
          usedVariants.add(positional);
          patch.variant = positional;
        }
      }
      if (existing.order == null) {
        let order = i + 1;
        while (usedOrders.has(order)) order++;
        usedOrders.add(order);
        patch.order = order;
      }
      const def = defaultHeroSlides.find((d) => d.variant === variant) as any;
      if (def) {
        if (!existing.heroText?.trim()) patch.heroText = def.heroText;
        if (!existing.heroSubtext?.trim()) patch.heroSubtext = def.heroSubtext;
        if (!existing.slideLink && def.slideLink) patch.slideLink = def.slideLink;
        if (!existing.button1 && def.button1) patch.button1 = def.button1;
        if (!existing.button2 && def.button2) patch.button2 = def.button2;
        if (def.features) {
          const features = existing.features ?? [];
          if (features.length === 0) {
            patch.features = def.features;
          } else {
            let changed = false;
            const repaired = features.map(({ id, ...f }: any) => {
              const next = { ...f };
              if (/scientific/i.test(next.tag ?? '')) {
                next.tag = '100% Transparent';
                changed = true;
              }
              const defLink = def.features.find((d: any) => d.iconType === next.iconType)?.link;
              if (!next.link && defLink) {
                next.link = defLink;
                changed = true;
              }
              return next;
            });
            if (changed) patch.features = repaired;
          }
        }
      }
      if (Object.keys(patch).length > 0) {
        strapi.log.info(`Repairing Hero Slide #${i + 1} (${Object.keys(patch).join(', ')})...`);
        await strapi.documents(heroSlideUid).update({ documentId: existing.documentId, data: patch });
      }
    }

    // 3. Seed Process Steps (Fix 2: Expose order field, compute number on frontend)
    const processStepUid = 'api::process-step.process-step';
    const processStepsExisting = await strapi.documents(processStepUid).findMany({ limit: 1 });
    if (processStepsExisting.length === 0) {
      strapi.log.info('Seeding Process Steps...');
      const steps = [
        {
          order: 1,
          stepTitle: 'Visit Your Nearest White Gold Branch',
          stepDescription: 'Walk into any of our branches with your gold jewellery. Our team will greet you and guide you through the entire selling process step by step.',
          leftDescription: 'Walk into any of our branches with your gold jewellery. Our team will greet you and guide you through the entire selling process step by step.'
        },
        {
          order: 2,
          stepTitle: 'Submit ID & Address Proof',
          stepDescription: 'Share a valid photo ID (Aadhaar, PAN, Passport or Voter ID) along with address proof for quick, hassle-free verification.',
          leftDescription: 'Keep your Aadhaar, PAN, Passport or Voter ID handy along with address proof so our team can verify your identity quickly.'
        },
        {
          order: 3,
          stepTitle: 'Professional Gold Purity Assessment',
          stepDescription: 'Our experts assess the purity of your gold using advanced XRF technology, right in front of you, for complete transparency.',
          leftDescription: 'Our experts use advanced XRF technology to test the purity of your gold right in front of you, ensuring complete transparency.'
        },
        {
          order: 4,
          stepTitle: 'Get the Latest Live Gold Rate',
          stepDescription: 'Your gold is valued against the current live market rate, ensuring you always get the fairest, most accurate price.',
          leftDescription: "We value your gold against today's live market rate, so you always get the fairest and most accurate price."
        },
        {
          order: 5,
          stepTitle: 'Instant Payment',
          stepDescription: 'Receive your payment instantly via bank transfer or cash, immediately after the valuation is complete.',
          leftDescription: 'Once the valuation is complete, receive your payment instantly via bank transfer or cash — no waiting around.'
        }
      ];
      for (const step of steps) {
        await strapi.documents(processStepUid).create({ data: step });
      }
    }

    // 4. Seed Difference Boxes (also replaces the original seeded cards the website ignores)
    await seedDifferenceBoxes(strapi);

    // 4b. Seed Comparison Rows
    const comparisonRowUid = 'api::comparison-row.comparison-row';
    const comparisonRowsExisting = await strapi.documents(comparisonRowUid).findMany({ limit: 1 });
    if (comparisonRowsExisting.length === 0) {
      strapi.log.info('Seeding Comparison Rows...');
      const rows = [
        { order: 1, title: 'Valuation of your Gold', mgpText: 'Multilevel scientific testing for exact Gold value only', tradText: 'Touchstone gives approximate Gold value' },
        { order: 2, title: 'Cleaning of your Gold', mgpText: 'Cleans the Gold with ultrasonic machine to get accurate weight', tradText: 'Do not clean and deduct melting cost directly' },
        { order: 3, title: 'Weighing of your Gold', mgpText: 'Takes up to 3 decimals points (per gram) that are showing on the weighing scale', tradText: 'Round off to lowest number showing on the weighing scale' },
        { order: 4, title: 'Gold rate', mgpText: 'Uses current market rate', tradText: 'Use lowest Gold rate of the day' },
        { order: 5, title: 'Melting of your Gold', mgpText: 'Multilevel scientific testing for exact Gold value only', tradText: 'Use low quality crucibles which allows Gold particles to remain inside after melting' },
        { order: 6, title: 'Mode of payment / invoicing', mgpText: 'Up to Rs 10,000 given as cash. Amounts higher than Rs 10,000 instantly paid to your bank account via NEFT/IMPS/RT. Invoice is always shared.', tradText: 'Cash payment with no invoice given' },
      ];
      for (const row of rows) {
        await strapi.documents(comparisonRowUid).create({ data: row });
      }
    }

    // 5. Seed Promo Slides
    const promoSlideUid = 'api::promo-slide.promo-slide';
    const promoSlidesExisting = await strapi.documents(promoSlideUid).findMany({ limit: 1 });
    if (promoSlidesExisting.length === 0) {
      strapi.log.info('Seeding Promo Slides...');
      const slides = [
        {
          heading: 'A Legacy Of',
          highlight: 'Trust, Truth & Tradition',
          description: 'The Muthoot Pappachan Group, with a reputation shaped over decades of high quality practices, total customer satisfaction and steady growth, has become one of the most trusted names in the business.',
          button: { enabled: true, label: 'Read More', link: '#branches' }
        },
        {
          heading: 'Built On',
          highlight: 'Transparency & Fairness',
          description: 'Every transaction is backed by science-driven valuation and complete honesty, so customers always know exactly what their gold is worth.',
          button: { enabled: true, label: 'Read More', link: '#branches' }
        },
        {
          heading: 'Driven By',
          highlight: 'Customer First Values',
          description: 'From the first visit to the final payment, every step is designed around convenience, speed and putting the customer’s interest ahead of everything else.',
          button: { enabled: true, label: 'Read More', link: '#branches' }
        }
      ];
      for (const slide of slides) {
        await strapi.documents(promoSlideUid).create({ data: slide });
      }
    }

    // 6. Seed Testimonials
    const testimonialUid = 'api::testimonial.testimonial';
    const testimonialsExisting = await strapi.documents(testimonialUid).findMany({ limit: 1 });
    if (testimonialsExisting.length === 0) {
      strapi.log.info('Seeding Testimonials...');
      const reviews = [
        {
          customerName: 'SACHIN JONEJA',
          location: 'Mumbai',
          rating: 5,
          testimonialText: 'My mother and I have sold some very old gold over the past few months to three different organizations. One was a branch of an old established famous Jeweller in Mumbai while two were only buyers of gold. Of these, our experience with Muthoot Gold Point has been by far the best. We were impressed with both the completely transparent and speedy procedure as well as the courteous and knowledgeable staff.'
        },
        {
          customerName: 'Basvaraju',
          location: 'Bengaluru, Karnataka',
          rating: 5,
          testimonialText: 'I wanted to sell some gold jewellery to pay for the construction of my house – my contractor had cheated us. I saw the MGP advertisement on a government bus and decided to meet them as I was in great need. My earlier experience of selling the gold had not been good. But, the salesperson at MGP sat and explained each process of how they value the gold. I was totally impressed by their transparency and detailing.'
        },
        {
          customerName: 'Srinarayan',
          location: 'Chennai, Tamil Nadu',
          rating: 5,
          testimonialText: 'I can never forget Muthoot Gold Point. If I had not come to know about MGP at the right time, I could have lost everything. In family and business, money is tight, when you need it the most. At these times, if there is a provision to sell your gold, plot of land, house and silver, then you can meet your difficulties easily. In my experience, MGP is the best solution for all those people looking to sell their gold and silver.'
        },
        {
          customerName: 'Vijay Sharma',
          location: 'Mumbai',
          rating: 5,
          testimonialText: 'I was looking to pay the last year’s fee for my eldest son’s engineering college, I did not have enough money. My wife asked me to sell all our gold jewellery and coins we had collected over the years. I went to some local jewellers and was shocked – they offered less than half of the value of the gold.'
        },
        {
          customerName: 'AMAR SINGH',
          location: 'Delhi',
          rating: 5,
          testimonialText: 'When my father needed an emergency by-pass, I took all the jewellery and sold gold for cash, I had to MGP, straight away. I went to them as soon as the doctor told me and within minutes, they had assessed the true value of the gold. They gave me a receipt and transferred the money to my account. Thanks to their operation!'
        }
      ];
      for (const r of reviews) {
        await strapi.documents(testimonialUid).create({ data: r });
      }
    }

    // 7. Seed FAQs
    const faqUid = 'api::faq.faq';
    const faqsExisting = await strapi.documents(faqUid).findMany({ limit: 1 });
    if (faqsExisting.length === 0) {
      strapi.log.info('Seeding FAQs...');
      const faqs = [
        {
          order: 1,
          question: 'Why Should I Choose Muthoot Gold Point to Sell my Gold?',
          answer: 'Citizenship by Investment (CBI) is a process where individuals can gain citizenship by investing in a country. The process involves applying to a government-approved program, undergoing a background check, and, if approved, making an economic contribution and Citizenship by Investment (CBI) is a process where in',
          section: 'home' as const
        },
        {
          order: 2,
          question: 'How Much Do Gold Buyers Pay For Gold?',
          answer: 'Valuation is based on the live market rate of gold, adjusted for purity and the net weight of your ornaments.',
          section: 'home' as const
        },
        {
          order: 3,
          question: 'How Is Valuation Done And How Long Does It Take?',
          answer: 'Valuation is done using XRF technology right in front of you and typically takes only a few minutes to complete.',
          section: 'home' as const
        },
        {
          order: 4,
          question: 'How Is Gold Price Per Gram Calculated?',
          answer: 'The price per gram is calculated using the live gold rate multiplied by the purity percentage of your gold.',
          section: 'home' as const
        },
        {
          order: 5,
          question: 'Do I need any documents for selling my jewelry?',
          answer: 'Yes, a valid photo ID and address proof are required to complete the sale.',
          section: 'home' as const
        }
      ];
      for (const faq of faqs) {
        await strapi.documents(faqUid).create({ data: faq });
      }
    }

    // 8. States & Branches: Branch data is dynamically fetched directly from Muthoot Branch Master API.
    // Static database seeding is disabled to prevent stale data.

    // 8b. Seed Career Page Settings and Departments
    const careerSettingUid = 'api::career-page-setting.career-page-setting';
    const careerSettingExisting = await strapi.documents(careerSettingUid).findFirst();
    if (!careerSettingExisting) {
      strapi.log.info('Seeding Career Page Settings...');
      await strapi.documents(careerSettingUid).create({
        data: {
          heroHeading: 'Join the Muthoot Gold Point Team',
          heroSubheading: 'Build a rewarding career with India’s most trusted gold buying organization. We foster talent, integrity, and career growth.',
          cultureHeading: 'Why Join Muthoot?',
          cultureDescription: 'At Muthoot Gold Point, we believe our people are our strongest asset. We provide a collaborative, transparent, and growth-oriented work environment with competitive benefits and continuous learning opportunities.',
          seoTitle: 'Careers | Work With Muthoot Gold Point',
          seoDescription: 'Explore open job opportunities and build your career with Muthoot Gold Point.'
        }
      });
    } else if (careerSettingExisting.cultureHeading === 'Why Work With Us?') {
      strapi.log.info('Updating Career Page Settings with new Culture Heading...');
      await strapi.documents(careerSettingUid).update({
        documentId: careerSettingExisting.documentId,
        data: {
          cultureHeading: 'Why Join Muthoot?'
        }
      });
    }

    const deptUid = 'api::job-department.job-department';
    let deptsList = await strapi.documents(deptUid).findMany({});
    if (deptsList.length === 0) {
      strapi.log.info('Seeding Job Departments...');
      const defaultDepts = [
        { name: 'Operations', slug: 'operations' },
        { name: 'Technology', slug: 'technology' },
        { name: 'Sales & Marketing', slug: 'sales-marketing' },
        { name: 'Finance & Accounting', slug: 'finance-accounting' }
      ];
      for (const dept of defaultDepts) {
        await strapi.documents(deptUid).create({ data: dept });
      }
      deptsList = await strapi.documents(deptUid).findMany({});
    }

    const posUid = 'api::job-position.job-position';
    const posExisting = await strapi.documents(posUid).findMany({ limit: 1 });
    if (posExisting.length === 0 && deptsList.length > 0) {
      strapi.log.info('Seeding Initial Job Positions...');
      const opsDept = deptsList.find(d => d.slug === 'operations') || deptsList[0];
      const salesDept = deptsList.find(d => d.slug === 'sales-marketing') || deptsList[0];
      const techDept = deptsList.find(d => d.slug === 'technology') || deptsList[0];

      const initialJobs = [
        {
          title: 'Branch Relationship Executive',
          slug: 'branch-relationship-executive',
          department: salesDept.documentId,
          location: 'Bengaluru, India',
          employmentType: 'Full-time' as const,
          experienceLevel: '1-3 Years',
          summary: 'Engage with clients, explain the gold valuation and selling process, and build lasting customer relationships at our branches.',
          description: 'We are seeking a proactive Branch Relationship Executive to engage with clients, explain the gold valuation and selling process, and build lasting customer relationships at our branches.',
          requirements: 'Prior experience in retail banking, gold loan, or financial services sales. Excellent verbal communication and customer relationship skills.',
          isOpen: true,
          postedDate: new Date().toISOString().split('T')[0]
        },
        {
          title: 'Customer Relationship Manager',
          slug: 'customer-relationship-manager',
          department: opsDept.documentId,
          location: 'Chennai, India',
          employmentType: 'Full-time' as const,
          experienceLevel: '3-5 Years',
          summary: 'Ensure smooth branch operations, oversee transparent gold testing protocols, and handle client escalations.',
          description: 'Ensure smooth branch operations, oversee transparent gold testing protocols, handle client escalations, and manage a team of valuation executives to guarantee top-tier service.',
          requirements: 'Proven track record in operations management in gold loan or gold buying sector. Strong leadership abilities and team management experience.',
          isOpen: true,
          postedDate: new Date().toISOString().split('T')[0]
        },
        {
          title: 'Frontend React/Next.js Developer',
          slug: 'frontend-react-nextjs-developer',
          department: techDept.documentId,
          location: 'Bengaluru / Hybrid',
          employmentType: 'Full-time' as const,
          experienceLevel: '2-4 Years',
          summary: 'Craft beautiful, responsive, and high-performance web applications using React and Next.js.',
          description: 'Join our digital transformation team to craft beautiful, responsive, and high-performance web applications using React, Next.js, and modern styling libraries.',
          requirements: 'Strong expertise in JavaScript, TypeScript, React.js, and Next.js. Experience building responsive layouts with pixel-perfect CSS.',
          isOpen: true,
          postedDate: new Date().toISOString().split('T')[0]
        },
        {
          title: 'Valuation & XRF Specialist',
          slug: 'valuation-xrf-specialist',
          department: opsDept.documentId,
          location: 'Mumbai, India',
          employmentType: 'Full-time' as const,
          experienceLevel: '1-3 Years',
          summary: 'Conduct scientific purity assessment of gold ornaments using XRF testing machines.',
          description: 'Conduct scientific purity assessment of gold ornaments using advanced XRF testing machines, explain purity findings transparently to clients, and handle instant cash processing.',
          requirements: 'Technical proficiency in gold testing or laboratory evaluation methods. High integrity and focus on transparency.',
          isOpen: true,
          postedDate: new Date().toISOString().split('T')[0]
        }
      ];

      for (const job of initialJobs) {
        await strapi.documents(posUid).create({ data: job });
      }
    }

    // 8a. Seed About Us Page
    const aboutUsUid = 'api::about-us-page.about-us-page';
    const aboutUsData = {
      heroEyebrow: "A Muthoot Exim (P) Ltd. Enterprise",
      heroTitle: "Muthoot Gold Point, Precision You Can Trust",
      heroDescription: "Muthoot Gold Point is a unit of Muthoot Exim (P) Ltd., the precious metal vertical of the Muthoot Pappachan Group that specialises in innovative products and offerings in the precious metal space. The vertical gives customers access to quality products that meet the highest standards at an affordable price. Apart from Muthoot Gold Point, Muthoot Exim’s flagship products include Swarnavarsham, Swethavarsham, and Corporate gifting.\nVisit the corporate website of Muthoot EXIM (P) Ltd to know more about the company: www.muthootexim.com\nMuthoot Gold Point is the first national-level organised sector player to get into the recycling of gold that is in sync with the Vision laid down by the Government of India for the Indian Gold Industry.\nWe enable customers to sell gold in a transparent and efficient manner. The unparalleled experience of selling old gold for instant cash is 100% fair and precise. Our customers enjoy a safe, transparent and scientifically tested way of selling gold.\nMobile Muthoot Gold Point, India’s first mobile gold buying van, buys gold at the customer’s doorstep. Continuing with our Group values around trust, we take the XRF and ultrasonic machines to the customer’s doorstep to ensure they are getting maximum value for their gold.",
      heroButtonText: "Sell Your Gold",
      heroButtonLink: "#what-we-do",
      heroChecklist: [
        { text: "133+ years of Muthoot Pappachan Group legacy" },
        { text: "India's first organised-sector gold recycler" }
      ],
      recyclingSubtitle: "Closed-Loop Ecosystem",
      recyclingTitle: "What Do We Do With \nThe Gold We Buy?",
      recyclingDescription: "Every gram we buy is refined into 995 investment-grade gold bars and re-channeled into domestic markets, stabilizing local demand and curbing the nation's reliance on imports.",
      recyclingSteps: [
        { title: 'Scientific Valuation', desc: 'Our gold is valued transparently using ultrasonic cleaning and advanced XRF gold-testing machines right in front of you.' },
        { title: 'Refinement into 995 Gold Bars', desc: 'All gold purchased from customers is sent to government-approved refineries and cast into pure 995 investment-grade gold bars.' },
        { title: 'Reducing Import Dependence', desc: "By recycling domestic gold and supplying it back to local markets, we directly reduce India's heavy dependency on gold imports." }
      ],
      historySubtitle: "Legacy & Heritage",
      historyTitle: "Our Historic Milestones",
      historyDescription: "From a local Kerala grain trader in 1887 to a multi-billion dollar diversified conglomerate.",
      historyMilestones: [
        { year: "1887", title: "Humble Beginnings", desc: "Muthoot Ninan Mathai started humbly as a retail and wholesale trader of grains at Kozhencherry, and later launched a Chit Funds business for estate workers." },
        { year: "1950s", title: "Gold Loan Pioneer", desc: "The family entered the gold loan business and became the largest player in Chits & Gold Loans." },
        { year: "1979", title: "Muthoot Pappachan Group Formed", desc: "An amicable family partition led to the genesis of the Muthoot Pappachan Group under Late Mathew M Thomas." },
        { year: "Today", title: "133 Years of Legacy", desc: "Empowering Indians across Financial Services, Hospitality, Automotive, Realty, IT Services, Healthcare, Precious Metals, Global Services and Alternate Energy." }
      ],
      parentEyebrow: "Parent Conglomerate",
      parentTitle: "About The Muthoot Pappachan Group",
      parentDescription: "Popularly known as Muthoot Blue, the group is built on the bedrock of Trust and shaped by the core values of Integrity, Collaboration, and Excellence. With its genesis in founder Shri Muthoot Pappachan's unwavering faith in love, respect, and duty towards humanity, it has evolved into a massive business conglomerate that places the well-being of the underserved masses of India at the very center of its purpose.",
      parentCompareHeading: "A Massive Business Conglomerate",
      parentChecklist: [
        { text: "Trusted and reliable since 1887" },
        { text: "Empowering millions of Indians to rise above their ordinariness" }
      ],
      parentStats: [
        { number: "133+", label: "Years of Legacy" },
        { number: "4,200+", label: "Branches" },
        { number: "100k+", label: "Daily Customers" },
        { number: "24,000+", label: "Employees" }
      ],
      philanthropySubtitle: "Social Commitment",
      philanthropyTitle: "Our Unwavering Focus on Philanthropy",
      philanthropyDescription: "Armed with a commitment to society, the Group set up the Muthoot Pappachan Foundation (MPF), a Public Charitable Trust and the CSR arm of MPG.",
      philanthropyInitiativeTitle: "HEEL Initiative",
      philanthropyInitiativeDesc: "The corporate social responsibility (CSR) programs of Muthoot Blue revolve around the signature theme HEEL, touching thousands of lives by enhancing capabilities, providing health relief, and establishing self-reliant livelihoods.",
      philanthropyPillars: [
        { letter: "H", title: "Health", desc: "Providing access to quality healthcare, diagnostics, and medical equipment in rural and economically backward regions." },
        { letter: "E", title: "Education", desc: "Supporting primary education, establishing learning centers, providing scholarships, and supporting digital classroom infrastructures." },
        { letter: "E", title: "Environment", desc: "Promoting green cover, driving clean energy solutions, encouraging organic farming methods, and supporting water harvesting programs." },
        { letter: "L", title: "Livelihood", desc: "Empowering under-served communities, youth, and women through skill development, vocational courses, and self-employment training." }
      ],
      philanthropyConclusion: "We believe in building a \"Business Without Boundaries\", where obstacles are treated as stepping stones to growth. We strive to take the world forward with perseverance, commitment, and sincerity. Indeed, the possibilities are infinite!",
      presentSubtitle: "Present Day",
      presentTitle: "Where We Stand Today",
      presentDescription: "Currently serving over 5 million customers through a nation-wide workforce of 24,000 employees.",
      presentSubDescription: "Our customer-centric approach and constant innovation in products cater to changing customer needs, helping us secure lifelong loyalty. By adopting state-of-the-art technology without compromising our core ethics, we serve over 100,000 customers daily.",
      presentCardTag: "One-Stop Solution",
      presentCardTitle: "The Financial Supermarket",
      presentCardDesc: "Each of our 4,200+ branches operates as a comprehensive financial hub, housing a diverse range of products designed to empower local ambitions under a single roof.",
      presentServicesTitle: "Services Offered at Our Branches",
      presentServices: [
        { title: "Gold Loans", icon: "💰" },
        { title: "Small Business Loans", icon: "💼" },
        { title: "Affordable Housing Loans", icon: "🏠" },
        { title: "Two Wheeler Loans", icon: "🏍️" },
        { title: "Used-car Loans", icon: "🚗" },
        { title: "Domestic Money Transfer", icon: "💸" },
        { title: "International Remittance", icon: "🌐" },
        { title: "Foreign Exchange", icon: "💱" },
        { title: "Insurance Products & Services", icon: "🛡️" },
        { title: "Wealth Management Services", icon: "📈" },
        { title: "Affordable Gold Jewellery", icon: "✨" }
      ],
      seoTitle: "About Us | Muthoot Gold Point",
      seoDescription: "Learn about Muthoot Gold Point, a unit of Muthoot Exim, and our legacy of trust, scientific gold valuation, and transparency."
    };

    const aboutUsExisting = await strapi.documents(aboutUsUid).findFirst();
    if (!aboutUsExisting) {
      strapi.log.info('Seeding About Us Page...');
      await strapi.documents(aboutUsUid).create({ data: aboutUsData });
    }

    // 8c. Seed Contact Us Page
    const contactUsUid = 'api::contact-us-page.contact-us-page';
    const defaultContactUsData = {
      heroHeading: "We’re Just A Message Away.",
      heroLead: "Have questions or need assistance? We’re here to help you with all your gold loan & selling needs.",
      formTitle: "Write to us",
      officeTitle: "Registered *Office*",
      officeName: "MUTHOOT GOLD POINT",
      officeAddress: "Muthoot Exim Private Limited, 40/7384 Muthoot Towers, M.G. Road, Ernakulam, Kerala - 682035",
      officePhone1: "0484 2351481",
      officePhone2: "0484 2351494",
      officeEmail: "info@muthootexim.com",
      officeMapUrl: "https://maps.google.com/maps?q=Muthoot%20Towers,%20MG%20Road,%20Ernakulam,%20Kerala%20682035&t=&z=15&ie=UTF8&iwloc=&output=embed",
      officeMapPopupTitle: "Muthoot Towers",
      officeMapPopupText: "M.G. Road, Ernakulam, Kerala - 682035",
      formServices: [
        { text: "Sell Gold for Cash" },
        { text: "Release Pledged Gold" },
        { text: "Mobile Van Appointment" },
        { text: "Branch Enquiry" },
        { text: "Gold Valuation & Purity Check" },
        { text: "Other Assistance" }
      ],
      formServicePlaceholder: "Select Service*",
      formMessagePlaceholder: "Your Message / Query",
      formSubmitLabel: "Send Message",
      formSendingLabel: "Sending...",
      formSuccessText: "Thank you for contacting us, we have received your enquiry. Our team will get back to you shortly.",
      seoTitle: "Contact Us | Muthoot Gold Point",
      seoDescription: "Get in touch with Muthoot Gold Point."
    };
    const contactUsExists = await strapi.documents(contactUsUid).findFirst();
    if (!contactUsExists) {
      strapi.log.info('Seeding Contact Us Page Data...');
      await strapi.documents(contactUsUid).create({
        data: defaultContactUsData,
        status: 'published'
      });
    } else {
      if (!contactUsExists.formServicePlaceholder || !contactUsExists.officeTitle) {
        strapi.log.info('Updating Contact Us Page with missing form labels and services...');
        await strapi.documents(contactUsUid).update({
          documentId: contactUsExists.documentId,
          data: defaultContactUsData
        });
      }
    }

    // 8d. Seed Gold Rate Page
    const goldRateUid = 'api::gold-rate-page.gold-rate-page';
    const defaultGoldRateData = {
      seoTitle: "Today's Gold Rate | Gold Price Per Gram | Gold Point",
      seoDescription: "Check today's gold rate and gold price per gram. Calculate the estimated value of your gold and explore transparent gold valuation with Gold Point.",
      heroTitle: "Live Gold Rates & Valuation",
      heroDescription: "Get the most accurate and real-time market value for your gold.",
      whyTitle: "Why Gold Rate",
      whyTitleHighlight: "Changes",
      whyReasons: [
        { title: "Global Gold Prices", desc: "International gold prices directly impact domestic rates." },
        { title: "Exchange Rates", desc: "Changes in INR vs USD affect the price of gold in India." },
        { title: "Demand & Supply", desc: "Higher demand or lower supply increases gold prices." },
        { title: "Economic Conditions", desc: "Inflation, interest rates & market volatility influence gold prices." },
        { title: "Global Events", desc: "Geopolitical events and economic news impact market trends." }
      ],
      valuationTitle: "Our Transparent",
      valuationTitleHighlight: "Valuation Process",
      valuationSteps: [
        { title: "Check Today's Gold Rate", desc: "We use the latest live rate for accurate valuation." },
        { title: "Bring Your Gold", desc: "Visit our nearest branch with your gold." },
        { title: "Purity Verification", desc: "Your gold is tested using advanced equipment." },
        { title: "Weight Assessment", desc: "Accurate weight is measured for precise calculation." },
        { title: "Get Your Gold Value", desc: "You receive a transparent and instant gold valuation." }
      ],
      ctaTitle: "Ready to Know What Your Gold Is Worth?",
      ctaSubtext: "Get a transparent valuation for your gold from our experts.",
      ctaPrimaryLabel: "Sell Your Gold",
      ctaSecondaryLabel: "Find a Branch",
      ctaSecondaryLink: "/#branches"
    };

    const goldRateExists = await strapi.documents(goldRateUid).findFirst();
    if (!goldRateExists) {
      strapi.log.info('Seeding Gold Rate Page Data...');
      await strapi.documents(goldRateUid).create({ data: defaultGoldRateData });
    } else {
      if (!goldRateExists.whyTitle || !goldRateExists.valuationTitle || !goldRateExists.ctaTitle) {
        strapi.log.info('Updating Gold Rate Page with missing whyReasons/valuationSteps/cta fields...');
        await strapi.documents(goldRateUid).update({
          documentId: goldRateExists.documentId,
          data: defaultGoldRateData
        });
      }
    }

    // 8e. Seed Mobile Van Page
    const mobileVanUid = 'api::mobile-van-page.mobile-van-page';
    const mobileVanExists = await strapi.documents(mobileVanUid).findFirst();
    if (!mobileVanExists) {
      strapi.log.info('Seeding Mobile Van Page Data...');
      await strapi.documents(mobileVanUid).create({
        data: {
          heroHeadingLight1: "Mobile",
          heroHeadingLight2: "Van",
          heroHeadingBold: "India’s First Mobile Gold Buying Van",
          heroDescription: "We bring our state-of-the-art gold valuation process directly to your doorstep. Safe, secure, and fully transparent.",
          howItWorksSubtitle: "Simple Process",
          howItWorksTitle: "How Our Mobile Van Works",
          howItWorksSteps: [
            { order: 1, title: 'Book an Appointment', desc: 'Call us or fill out our simple online form to schedule a visit at your convenience.' },
            { order: 2, title: 'Van Arrives at Your Doorstep', desc: 'Our fully equipped Mobile Van arrives at your location with trained valuation experts.' },
            { order: 3, title: 'On-the-Spot Valuation', desc: 'We test your gold using advanced XRF technology right in front of you.' },
            { order: 4, title: 'Instant Payment', desc: 'Receive cash or instant bank transfer for your gold immediately.' }
          ],
          testingMethodsTitle: "State-of-the-Art Technology On Wheels",
          testingMethods: [
            { title: 'XRF Gold Testing', desc: '100% accurate, non-destructive purity testing', iconType: 'flask' },
            { title: 'Ultrasonic Cleaning', desc: 'Removes dirt without damaging your gold', iconType: 'scale' },
            { title: 'Precision Weighing', desc: 'Weighed to 3 decimal places for maximum accuracy', iconType: 'rupee' }
          ],
          locationsTitle: "Where We Operate",
          locationsDescription: "Our Mobile Vans currently serve major metropolitan areas across India.",
          appointmentTitle: "Book Your Mobile Van Visit",
          appointmentDescription: "Experience the convenience of selling your gold from the comfort of your home.",
          seoTitle: "Mobile Van - Sell Gold at Home | Muthoot Gold Point",
          seoDescription: "Book our Mobile Van and sell your gold from the comfort of your home. We bring advanced XRF testing and instant payment directly to your doorstep."
        }
      });
    }

    
    // 8f. Seed Sell Gold Page Setting
    const sellGoldUid = 'api::sell-gold-page-setting.sell-gold-page-setting';
    const defaultSellGoldData = {
      seoTitle: 'Sell Gold for Cash | Muthoot Gold Point',
      seoDescription: 'Sell your old gold and get cash instantly with 100% fair and precise gold buying. Free purity testing, 100% transparent process, and free ultrasonic cleaning.',
      seoKeywords: 'Sell Gold, Cash for Gold, Gold Buyers, Sell Old Gold, Muthoot Gold Point, Instant Cash for Gold',
      heroTitle: 'Sell Your Gold',
      heroTitleHighlight: 'Get Cash Instantly',
      heroSubtitle: 'Safe, transparent and scientifically tested way of selling gold.',
      heroBullets: [
        { text: 'Free purity testing of your gold' },
        { text: '100% transparent process' },
        { text: 'Free Ultrasonic cleaning of ornaments' }
      ],
      heroFormTitle: 'GET IN TOUCH',
      heroFormSubtitle: 'Fill in the form and our team will get back to you with various information of Muthoot Gold Point.',
      heroFormSuccessText: 'Thank you for contacting us, we have received your enquiry. Our team will get back to you shortly.',
      heroFormResetLabel: 'Submit Another Request',
      overviewEyebrow: 'WHY MUTHOOT GOLD POINT',
      overviewTitle: 'Sell Your Gold',
      overviewTitleHighlight: 'Get Cash Instantly!',
      overviewSubtitle: 'Muthoot Gold Point offers a safe and transparent way to sell your gold.',
      overviewDescription: 'Muthoot Gold Point makes it easy and convenient to sell gold for cash with a safe and transparent process. With branches across India and mobile van services in selected cities (Mumbai, Kalyan & Bengaluru), customers can get their gold cleaned for free and have its weight and purity checked using advanced XRF machines. The transparent evaluation process helps customers understand the value of their gold before selling it. Payments up to ₹10,000 are made in cash, while higher amounts are transferred securely through IMPS, NEFT, or RTGS. By promoting gold recycling, Muthoot Gold Point helps reduce the need for gold mining, conserve natural resources, protect the environment, and reduce India’s dependence on gold imports.',
      overviewButtonLabel: 'Visit Your Nearest Branch Today',
      overviewButtonLink: '/#branches',
      overviewTile1: 'Free purity testing\nof your Gold',
      overviewTile2: 'Accurate 3-decimal\nweight measurement',
      overviewTile3: 'Instant bank transfer\nor cash payout',
      overviewTile4: '100% transparent\nevaluation process',
      contactTitle: 'Get in',
      contactTitleHighlight: 'Touch',
      contactDescription: 'Have questions about your gold valuation? Our experts are here to help you through the entire process.',
      contactPhone: '1800 102 1616',
      contactEmail: 'info@muthootexim.com',
      contactSuccessText: 'Thank you for contacting us, we have received your enquiry. Our team will get back to you shortly.',
      trustBadgePrefix: 'Trusted by',
      trustBadgeHighlight: 'Customers',
      trustBadgeSuffix: 'Across India'
    };
    const sellGoldExists = await strapi.documents(sellGoldUid).findFirst();
    if (!sellGoldExists) {
      strapi.log.info('Seeding Sell Gold Page Setting Data...');
      try {
        await strapi.documents(sellGoldUid).create({ data: defaultSellGoldData });
      } catch (err) {
        strapi.log.warn(`Skipped Sell Gold Page Setting seed: ${(err as Error).message}`);
      }
    } else {
      if (!sellGoldExists.overviewEyebrow || !sellGoldExists.heroTitle || !sellGoldExists.contactTitle) {
        strapi.log.info('Updating Sell Gold Page Setting with default overview/contact/hero fields...');
        await strapi.documents(sellGoldUid).update({
          documentId: sellGoldExists.documentId,
          data: defaultSellGoldData
        });
      }
    }

    // 8g. Seed Shared Media (single type; returns 404 until a row exists)
    const sharedMediaUid = 'api::shared-media.shared-media';
    const sharedMediaExists = await strapi.documents(sharedMediaUid).findFirst();
    if (!sharedMediaExists) {
      strapi.log.info('Seeding Shared Media...');
      await strapi.documents(sharedMediaUid).create({ data: {} });
    }

    // 8h. Seed Footer Setting Presence States
    const footerSettingUid = 'api::footer-setting.footer-setting';
    const defaultPresenceStates = [
      { label: 'Madhya Pradesh', url: '/#branches' },
      { label: 'Andhra Pradesh', url: '/#branches' },
      { label: 'Kerala', url: '/#branches' },
      { label: 'Telangana', url: '/#branches' },
      { label: 'Maharashtra', url: '/#branches' },
      { label: 'Tamil Nadu', url: '/#branches' },
      { label: 'Karnataka', url: '/#branches' },
      { label: 'Uttar Pradesh', url: '/#branches' },
      { label: 'Delhi NCR', url: '/#branches' },
      { label: 'West Bengal', url: '/#branches' },
      { label: 'Haryana', url: '/#branches' },
      { label: 'Rajasthan', url: '/#branches' },
      { label: 'Odisha', url: '/#branches' },
      { label: 'Punjab', url: '/#branches' },
      { label: 'Uttarakhand', url: '/#branches' },
      { label: 'Gujarat', url: '/#branches' },
      { label: 'Chhattisgarh', url: '/#branches' },
      { label: 'Assam', url: '/#branches' },
    ];
    const defaultOtherWebsites = [
      { label: 'Muthoot Capital Services Ltd.', url: 'https://muthootcap.com/', isExternal: true },
      { label: 'Muthoot Housing Finance Company Ltd', url: 'https://www.muthoothousing.com/', isExternal: true },
      { label: 'Muthoot Microfin Ltd.', url: 'https://www.muthootmicrofin.com/', isExternal: true },
      { label: 'Muthoot Pappachan Group', url: 'https://muthoot.com/', isExternal: true },
      { label: 'Muthoot Blue', url: 'https://www.muthootfincorp.com/', isExternal: true },
    ];
    const defaultQuickLinks = [
      { label: 'About Us', url: '/about-us' },
      { label: 'Sell Gold for Cash', url: '/sell-gold-for-cash' },
      { label: "Today's Gold Rate", url: '/gold-rate' },
      { label: 'Branch Locator', url: '/#branches' },
      { label: 'Mobile Van', url: '/mobilevantab' },
      { label: 'Community', url: '/community' },
      { label: 'Career', url: '/career' },
      { label: 'Contact Us', url: '/contact-us' },
      { label: 'FAQs', url: '/faq' },
      { label: 'Blog', url: '/blog' },
      { label: 'Privacy Policy', url: '/privacy-policy' },
      { label: 'Testimonials', url: '/testimonials' }
    ];
    const fullDefaultFooterData = {
      presenceHeading: 'Our Presence - States',
      presenceStates: defaultPresenceStates,
      footerDescription: 'Muthoot Gold Point, a unit of Muthoot Exim (P) Ltd. (Precious Metals Division) is a venture of the Muthoot Pappachan Group. It is the first National level organised sector venture to get into recycling of Gold.',
      quickLinksHeading: 'Quick Links',
      quickLinks: defaultQuickLinks,
      legalText: 'CIN: U51909KL1998PTC012492 | GST Number: 32AACCM4564E1ZS',
      legalEmail: 'info@muthootexim.com',
      otherWebsitesLabel: 'Select our other websites',
      otherWebsites: defaultOtherWebsites,
      tollFreeHeading: 'Our Toll Free Number',
      tollFreeDescription: 'Call our toll-free number and talk to a customer care representative.',
      tollFreeNumber: '1800 102 1616',
      officeHeading: 'Registered Office',
      officeAddress: 'Muthoot Exim Private Limited Ground Floor Muthoot Towers, M.G.Road, Opposite Abad Plaza Ernakulam, Kerala, 682035',
      socialsHeading: 'Follow Us On',
      copyrightText: 'Copyright © Muthoot Exim Pvt 2026 - All Rights Reserved'
    };

    const footerSettingDocs = strapi.documents(footerSettingUid) as any;
    const footerSettingExisting = await footerSettingDocs.findFirst({ populate: ['presenceStates', 'quickLinks', 'legalLinks', 'otherWebsites'] });
    if (!footerSettingExisting) {
      strapi.log.info('Seeding Footer Setting with full default settings...');
      await footerSettingDocs.create({ data: fullDefaultFooterData });
    } else {
      const footerPatch: any = {};
      if (!footerSettingExisting.footerDescription) footerPatch.footerDescription = fullDefaultFooterData.footerDescription;
      if (!footerSettingExisting.quickLinksHeading) footerPatch.quickLinksHeading = fullDefaultFooterData.quickLinksHeading;
      if (!footerSettingExisting.legalText) footerPatch.legalText = fullDefaultFooterData.legalText;
      if (!footerSettingExisting.legalEmail) footerPatch.legalEmail = fullDefaultFooterData.legalEmail;
      if (!footerSettingExisting.otherWebsitesLabel) footerPatch.otherWebsitesLabel = fullDefaultFooterData.otherWebsitesLabel;
      if (!footerSettingExisting.tollFreeHeading) footerPatch.tollFreeHeading = fullDefaultFooterData.tollFreeHeading;
      if (!footerSettingExisting.tollFreeDescription) footerPatch.tollFreeDescription = fullDefaultFooterData.tollFreeDescription;
      if (!footerSettingExisting.officeHeading) footerPatch.officeHeading = fullDefaultFooterData.officeHeading;
      if (!footerSettingExisting.socialsHeading) footerPatch.socialsHeading = fullDefaultFooterData.socialsHeading;
      if (!footerSettingExisting.presenceStates || footerSettingExisting.presenceStates.length === 0) footerPatch.presenceStates = defaultPresenceStates;
      if (!footerSettingExisting.quickLinks || footerSettingExisting.quickLinks.length === 0) footerPatch.quickLinks = defaultQuickLinks;
      if (!footerSettingExisting.otherWebsites || footerSettingExisting.otherWebsites.length === 0) footerPatch.otherWebsites = defaultOtherWebsites;

      if (Object.keys(footerPatch).length > 0) {
        strapi.log.info('Updating Footer Setting with missing default headings and links...');
        await footerSettingDocs.update({
          documentId: footerSettingExisting.documentId,
          data: footerPatch
        });
      }
    }

    // 8i. Seed content pages (Community, FAQ, Privacy Policy, Testimonials, ...)
    await seedContentPages(strapi);

    // 9. Auto-configure Public Role Permissions
    try {
      const publicRole = await strapi.db.connection('up_roles').where('type', 'public').first();
      if (publicRole) {
        const roleId = publicRole.id;
        const actions = [
          'api::blog-page-setting.blog-page-setting.find',
          'api::blog-post.blog-post.find',
          'api::blog-post.blog-post.findOne',
          'api::category.category.find',
          'api::category.category.findOne',
          'api::faq.faq.find',
          'api::branch.branch.find',
          'api::state.state.find',
          'api::homepage.homepage.find',
          'api::shared-media.shared-media.find',
          'api::gold-rate-page.gold-rate-page.find',
          'api::mobile-van-page.mobile-van-page.find',
          'api::about-us-page.about-us-page.find',
          'api::contact-us-page.contact-us-page.find',
          'api::hero-slide.hero-slide.find',
          'api::process-step.process-step.find',
          'api::difference-box.difference-box.find',
          'api::comparison-row.comparison-row.find',
          'api::promo-slide.promo-slide.find',
          'api::testimonial.testimonial.find',
          'api::career-page-setting.career-page-setting.find',
          'api::job-department.job-department.find',
          'api::job-position.job-position.find',
          'api::job-position.job-position.findOne',
          'api::navbar-setting.navbar-setting.find',
          'api::footer-setting.footer-setting.find',
          'api::community-page.community-page.find',
          'api::faq-page.faq-page.find',
          'api::privacy-policy-page.privacy-policy-page.find',
          'api::testimonials-page.testimonials-page.find',
          'api::site-text.site-text.find',
          'api::lead-source-setting.lead-source-setting.find',
          'api::sell-gold-page-setting.sell-gold-page-setting.find',
          'api::global-stat.global-stat.find',
          'api::page.page.find',
          'api::job-application.job-application.create',
          'api::gold-valuation-submission.gold-valuation-submission.create',
          'api::all-lead.all-lead.create'
        ];

        for (const action of actions) {
          let perm = await strapi.db.connection('up_permissions').where('action', action).first();
          if (!perm) {
            const document_id = crypto.randomBytes(8).toString('hex');
            const [insertedId] = await strapi.db.connection('up_permissions').insert({
              action,
              document_id,
              created_at: new Date(),
              updated_at: new Date(),
              published_at: new Date(),
              locale: null
            });
            perm = { id: insertedId };
          }

          const link = await strapi.db.connection('up_permissions_role_lnk')
            .where({ permission_id: perm.id, role_id: roleId })
            .first();
          if (!link) {
            const ordRes = await strapi.db.connection('up_permissions_role_lnk')
              .where('role_id', roleId)
              .max('permission_ord as maxOrd')
              .first();
            const nextOrd = (ordRes?.maxOrd || 0) + 1;
            await strapi.db.connection('up_permissions_role_lnk').insert({
              permission_id: perm.id,
              role_id: roleId,
              permission_ord: nextOrd
            });
          }
        }
        
        // Explicitly remove unsafe OTP core routes and auth.register from public role
        const revokedActions = [
          'api::otp-request.otp-request.create',
          'api::otp-request.otp-request.find',
          'api::otp-request.otp-request.findOne',
          'api::otp-request.otp-request.update',
          'api::otp-request.otp-request.delete',
          'plugin::users-permissions.auth.register',
          'plugin::users-permissions.auth.forgotPassword',
          'plugin::users-permissions.auth.resetPassword',
          'plugin::users-permissions.auth.emailConfirmation',
          'plugin::users-permissions.auth.sendEmailConfirmation',
          'plugin::users-permissions.auth.connect',
          'plugin::users-permissions.auth.callback',
          'api::contact-submission.contact-submission.find',
          'api::contact-submission.contact-submission.findOne',
          'api::gold-valuation-submission.gold-valuation-submission.find',
          'api::gold-valuation-submission.gold-valuation-submission.findOne',
          'api::job-application.job-application.find',
          'api::job-application.job-application.findOne',
          'api::mobile-van-submission.mobile-van-submission.find',
          'api::mobile-van-submission.mobile-van-submission.findOne',
          'api::blog-enquiry.blog-enquiry.find',
          'api::blog-enquiry.blog-enquiry.findOne',
          'api::all-lead.all-lead.find',
          'api::all-lead.all-lead.findOne',
          // Revoke public create for server-side only submissions:
          'api::contact-submission.contact-submission.create',
          'api::mobile-van-submission.mobile-van-submission.create',
          'api::enquiry.enquiry.create',
          'api::blog-enquiry.blog-enquiry.create',
          'api::form-submission.form-submission.create',
          ...(process.env.ENFORCE_SERVER_SUBMISSIONS === 'true' ? [
            'api::job-application.job-application.create',
            'api::gold-valuation-submission.gold-valuation-submission.create',
            'api::all-lead.all-lead.create'
          ] : [])
        ];

        for (const action of revokedActions) {
          const perm = await strapi.db.connection('up_permissions').where('action', action).first();
          if (perm) {
            await strapi.db.connection('up_permissions_role_lnk')
              .where({ permission_id: perm.id, role_id: roleId })
              .del();
          }
        }
        strapi.log.info('Revoked Public role access to unsafe endpoints (OTP, submission PII, registration).');
      
      // H3: Disable public registration in users-permissions
      const upStore = strapi.store({ type: 'plugin', name: 'users-permissions', key: 'advanced' });
      const upConfig: any = await upStore.get() || {};
      if (upConfig.allow_register !== false) {
        upConfig.allow_register = false;
        await upStore.set({ value: upConfig });
        strapi.log.info('Disabled public registration in users-permissions.');
      }

      }
    } catch (err) {
      strapi.log.error('Failed to configure Public role permissions:', err);
    }

    // 10. Pre-seed / Update Content Manager Organizer Categories
    try {
      const organizerUid = 'plugin::content-manager-organizer.content-manager-configuration';
      const organizerConfig = {
        sortBy: 'custom',
        groups: [
          {
            id: 'pages-single-types',
            label: '📄 Single Types & Pages',
            defaultExpanded: true,
            kind: 'singleType',
            items: [
              'api::homepage.homepage',
              'api::shared-media.shared-media',
              'api::blog-page-setting.blog-page-setting',
              'api::career-page-setting.career-page-setting',
              'api::community-page.community-page',
              'api::faq-page.faq-page',
              'api::privacy-policy-page.privacy-policy-page',
              'api::testimonials-page.testimonials-page',
              'api::site-text.site-text'
            ]
          },
          {
            id: 'homepage-components',
            label: '🏠 Homepage Sections',
            defaultExpanded: true,
            kind: 'collectionType',
            items: [
              'api::hero-slide.hero-slide',
              'api::promo-slide.promo-slide',
              'api::process-step.process-step',
              'api::difference-box.difference-box',
              'api::comparison-row.comparison-row',
              'api::testimonial.testimonial'
            ]
          },
          {
            id: 'careers-and-jobs',
            label: '💼 Careers & Job Openings',
            defaultExpanded: true,
            kind: 'collectionType',
            items: [
              'api::job-position.job-position',
              'api::job-department.job-department',
              'api::job-application.job-application'
            ]
          },
          {
            id: 'blog-and-news',
            label: '📝 Blog & Categories',
            defaultExpanded: true,
            kind: 'collectionType',
            items: [
              'api::blog-post.blog-post',
              'api::category.category'
            ]
          },
          {
            id: 'locations-and-branches',
            label: '📍 Locations & Network',
            defaultExpanded: true,
            kind: 'collectionType',
            items: [
              'api::branch.branch',
              'api::state.state'
            ]
          },
          {
            id: 'leads-and-support',
            label: '📩 Enquiries & Support',
            defaultExpanded: true,
            kind: 'collectionType',
            items: [
              'api::form-submission.form-submission',
              'api::enquiry.enquiry',
              'api::faq.faq',
              'api::otp-request.otp-request'
            ]
          }
        ]
      };

      const existingConfig = await strapi.db.query(organizerUid).findOne({ where: { key: 'main' } });
      if (!existingConfig) {
        await strapi.db.query(organizerUid).create({
          data: {
            key: 'main',
            config: organizerConfig
          }
        });
        strapi.log.info('Seeded Content Manager Organizer configuration successfully.');
      } else {
        // Configs saved before the careers group existed: add it back without touching other groups.
        const careersGroup = organizerConfig.groups.find((g) => g.id === 'careers-and-jobs');
        const existingGroups: any[] = Array.isArray(existingConfig.config?.groups) ? existingConfig.config.groups : [];
        const hasJobApplications = existingGroups.some(
          (g) => Array.isArray(g?.items) && g.items.includes('api::job-application.job-application')
        );
        if (careersGroup && !hasJobApplications && !existingGroups.some((g) => g?.id === careersGroup.id)) {
          await strapi.db.query(organizerUid).update({
            where: { key: 'main' },
            data: { config: { ...existingConfig.config, groups: [...existingGroups, careersGroup] } }
          });
          strapi.log.info('Added missing Careers & Job Openings group to Content Manager Organizer.');
        }
      }
    } catch (err: any) {
      strapi.log.warn('Could not auto-configure Content Manager Organizer:', err.message || err);
    }

    // 10b. Seed an "HR" admin role (once) scoped to careers content. Admins can tune it later in
    // Settings → Roles; it is never re-synced. Its full read access on job applications is what
    // lets HR use the export / CV download buttons (see utils/verify-admin-session.ts).
    try {
      const roleService = strapi.service('admin::role') as any;
      const hrRoleExists = await strapi.db.query('admin::role').findOne({
        where: { $or: [{ code: 'hr' }, { name: 'HR' }] }
      });
      if (!hrRoleExists) {
        const hrRole = await roleService.create({
          name: 'HR',
          code: 'hr',
          description: 'Manages job openings, departments, the careers page and job applications.'
        });

        const careerSubjectActions: Record<string, string[]> = {
          'api::job-application.job-application': ['read', 'update'],
          'api::job-position.job-position': ['create', 'read', 'update', 'delete'],
          'api::job-department.job-department': ['create', 'read', 'update', 'delete'],
          'api::career-page-setting.career-page-setting': ['create', 'read', 'update'],
        };
        const { actionProvider } = strapi.service('admin::permission') as any;
        const actions = new Map<string, any>();
        for (const [subject, verbs] of Object.entries(careerSubjectActions)) {
          if (!strapi.contentType(subject as any)) continue;
          for (const verb of verbs) {
            const actionId = `plugin::content-manager.explorer.${verb}`;
            const action = actionProvider.get(actionId);
            if (!action) continue;
            const entry = actions.get(actionId) || { ...action, subjects: [] };
            entry.subjects.push(subject);
            actions.set(actionId, entry);
          }
        }
        const permissions = (strapi.service('admin::content-type') as any)
          .getPermissionsWithNestedFields([...actions.values()]);
        await roleService.assignPermissions(hrRole.id, permissions);
        strapi.log.info(`Seeded HR admin role with ${permissions.length} careers permissions.`);
      }
    } catch (err: any) {
      strapi.log.warn('Could not seed HR admin role:', err.message || err);
    }

    // 11. Admin User Invitation Email Database Lifecycle
    strapi.db.lifecycles.subscribe({
      models: ['admin::user'],
      async afterCreate(event) {
        try {
          const user = event.result;
          const registrationToken = user?.registrationToken || event.params?.data?.registrationToken;
          const email = user?.email || event.params?.data?.email;

          // 2. Only act when created user has a registrationToken and an email address
          if (!registrationToken || !email) {
            return;
          }

          const adminPublicUrl = process.env.ADMIN_PUBLIC_URL?.replace(/\/+$/, '');
          if (!adminPublicUrl) {
            if (process.env.NODE_ENV === 'production') {
              throw new Error('ADMIN_PUBLIC_URL environment variable is missing');
            }
            strapi.log.warn('Admin invitation email skipped: ADMIN_PUBLIC_URL is not configured.');
            return;
          }

          // 3. Build the exact registration link
          const link = `${adminPublicUrl}/admin/auth/register?registrationToken=${encodeURIComponent(registrationToken)}`;

          const rawFirstName = user?.firstname || event.params?.data?.firstname || '';
          const escapedFirstName = escapeHtml(rawFirstName);
          const greetingHtml = escapedFirstName ? `Hello ${escapedFirstName},` : 'Hello,';
          const greetingText = rawFirstName ? `Hello ${rawFirstName},` : 'Hello,';

          // 4. Dispatch invitation email with subject, text, and html
          const subject = "You've been invited to the MGP admin panel";
          const text = `${greetingText}\n\nYou have been invited to join the MGP admin panel.\n\nPlease complete your account registration using the following link:\n${link}\n\nPlease note: This link is personal and single-use.\nIf you weren't expecting this, ignore this email.`;

          const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Admin Panel Invitation</title>
</head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; line-height: 1.6; color: #1e293b; background-color: #f8fafc; margin: 0; padding: 24px;">
  <div style="max-width: 560px; margin: 0 auto; background-color: #ffffff; border-radius: 8px; padding: 32px; box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1); border: 1px solid #e2e8f0;">
    <h2 style="color: #0f172a; margin-top: 0; margin-bottom: 20px;">You've been invited to the MGP admin panel</h2>
    <p style="font-size: 15px; margin-bottom: 16px;">${greetingHtml}</p>
    <p style="font-size: 15px; margin-bottom: 24px;">You have been invited to join the <strong>MGP Admin Panel</strong>. Please complete your registration by clicking the button below:</p>
    <div style="margin: 28px 0; text-align: left;">
      <a href="${link}" style="background-color: #1e40af; color: #ffffff; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: 600; display: inline-block; font-size: 15px;">Accept Invitation & Register</a>
    </div>
    <p style="font-size: 13px; color: #64748b; line-height: 1.5; margin-bottom: 20px;">Or copy and paste this URL into your browser:<br/><a href="${link}" style="color: #1e40af; word-break: break-all;">${link}</a></p>
    <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 24px 0;" />
    <p style="font-size: 13px; color: #64748b; margin-bottom: 8px;"><strong>Note:</strong> This link is personal and single-use.</p>
    <p style="font-size: 13px; color: #94a3b8; margin: 0;">If you weren't expecting this, ignore this email.</p>
  </div>
</body>
</html>`;

          await strapi.plugin('email').service('email').send({
            to: email,
            subject,
            text,
            html,
          });

          strapi.log.info(`Invitation email sent to admin user ${email}`);

          // 5. Optional notification notice to INVITE_NOTIFY_EMAIL (WITHOUT registration link)
          const notifyEmail = process.env.INVITE_NOTIFY_EMAIL;
          if (notifyEmail) {
            const inviterUser = (strapi.requestContext?.get()?.state as any)?.user;
            const inviter = inviterUser
              ? [inviterUser.firstname, inviterUser.lastname].filter(Boolean).join(' ') || inviterUser.username || inviterUser.email || 'An admin'
              : 'A super admin';

            let roleName = 'Admin';
            if (Array.isArray(user?.roles) && user.roles.length > 0) {
              roleName = user.roles.map((r: any) => r.name || r.code || r).join(', ');
            } else if (event.params?.data?.roles) {
              const roleIds = Array.isArray(event.params.data.roles) ? event.params.data.roles : [event.params.data.roles];
              const fetchedRoles = await strapi.db.query('admin::role').findMany({ where: { id: { $in: roleIds } } });
              if (fetchedRoles?.length > 0) {
                roleName = fetchedRoles.map((r: any) => r.name || r.code).join(', ');
              }
            }

            const notifySubject = `Admin user invited: ${email}`;
            const notifyText = `${inviter} invited ${email} as ${roleName}.`;
            const notifyHtml = `<p><strong>${escapeHtml(inviter)}</strong> invited <strong>${escapeHtml(email)}</strong> as <strong>${escapeHtml(roleName)}</strong>.</p>`;

            await strapi.plugin('email').service('email').send({
              to: notifyEmail,
              subject: notifySubject,
              text: notifyText,
              html: notifyHtml,
            });
          }
        } catch (err: any) {
          // 6. Never log token or link; log short error code only without blocking user creation
          const errorCode = err?.code || err?.name || 'EMAIL_SEND_FAILED';
          strapi.log.error(`Failed to send admin invitation email [${errorCode}]`);
        }
      },
    });
  },
};


