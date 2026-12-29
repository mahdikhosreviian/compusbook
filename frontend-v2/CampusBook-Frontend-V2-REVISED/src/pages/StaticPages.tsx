import { Link, useParams } from "react-router-dom";
import {
  ArrowUpRight,
  BookOpen,
  BookOpenCheck,
  CircleHelp,
  Compass,
  FileSearch,
  Handshake,
  Headphones,
  Info,
  Landmark,
  LockKeyhole,
  MessageSquareOff,
  PackageSearch,
  ReceiptText,
  ShieldCheck,
  Sparkles,
  Truck,
  UserRoundSearch,
  Wallet,
} from "lucide-react";
import { useI18n } from "../lib/i18n";
import { useDocumentTitle } from "../lib/useAsync";
import {
  Badge,
  InlineNote,
  PageHeader,
  Reveal,
  SectionHeading,
  UnavailableState,
} from "../components/ui";

const ORBIT_ASSETS = [
  { src: "/assets/orbit-gear.png", fa: "چرخ‌دنده", en: "Gear" },
  { src: "/assets/orbit-book.png", fa: "کتاب باز", en: "Open book" },
  { src: "/assets/orbit-math.png", fa: "هندسه", en: "Geometry" },
  { src: "/assets/orbit-chemistry.png", fa: "بشر شیمی", en: "Flask" },
  { src: "/assets/orbit-blackhole.png", fa: "سیاه‌چاله", en: "Black hole" },
  { src: "/assets/orbit-chip.png", fa: "تراشه", en: "Chip" },
  { src: "/assets/orbit-statue.png", fa: "مجسمه", en: "Statue" },
];

export function AboutPage() {
  const { t, lang } = useI18n();
  useDocumentTitle(lang === "fa" ? "درباره ما" : "About");

  const copy =
    lang === "fa"
      ? {
          eyebrow: "درباره کمپس‌بوک",
          title: "بازار کتاب دانشگاه، روی دادهٔ واقعی",
          lede:
            "کمپس‌بوک نسخهٔ تازهٔ رابط کاربری برای بازار کتاب دانشگاه است: کاتالوگ واقعی، آگهی‌های دانشجویی، تأیید هویت دانشجو و جریان تأمین کتاب. هر عدد و هر وضعیت از API موجود خوانده می‌شود و هیچ موفقیت ساختگی نمایش داده نمی‌شود.",
          browse: "دیدن کاتالوگ",
          sourcing: "درخواست تأمین کتاب",
          railTitle: "هفت شیء در مدار",
          railBody:
            "هویت بصری از هفت شیء علمی و دانشگاهی ساخته شده است: چرخ‌دنده، کتاب باز، هندسه، بشر شیمی، سیاه‌چاله، تراشه و مجسمهٔ کلاسیک. این اشیا در Hero صفحهٔ خانه روی یک مدار سه‌بعدی می‌چرخند.",
          realTitle: "چه چیزی واقعی است؟",
          realLede: "این رابط فقط چیزهایی را نشان می‌دهد که بک‌اند فعلی واقعاً ارائه می‌دهد.",
          processTitle: "یک معامله چطور پیش می‌رود؟",
          processLede:
            "جریان C2C از آگهی دانشجو شروع می‌شود. سفارش در وضعیت انتظار پرداخت ساخته می‌شود و تا تأیید واقعی پرداخت، اطلاعات تماس طرفین نمایش داده نمی‌شود.",
          splitTitle: "دو مسیر مستقل",
          splitLede:
            "بازار C2C دانشجویی و تأمین کتاب دو جریان جدا با موجودی، قیمت و وضعیت جدا هستند و در رابط با هم مخلوط نمی‌شوند.",
          honestyTitle: "شفافیت دربارهٔ کمبودها",
          honestyBody:
            "چت، تیکت پشتیبانی، نظر و امتیاز، علاقه‌مندی و مدیریت نشست در بک‌اند فعلی endpoint ندارند. به‌جای ساختن داده یا موفقیت جعلی، این صفحات وضعیت «بدون API» را نشان می‌دهند و مسیرهای واقعی پیگیری را پیشنهاد می‌کنند.",
          honestyAction: "دیدن وضعیت وابستگی‌ها",
          ctaTitle: "آمادهٔ کاوش؟",
          ctaBody: "از کاتالوگ شروع کنید یا اگر کتاب مورد نیازتان نیست، درخواست تأمین ثبت کنید.",
          c2cTitle: "بازار دانشجویی (C2C)",
          c2cBody:
            "دانشجوی تأییدشده نسخهٔ فیزیکی کتاب را با عکس واقعی، وضعیت سلامت و قیمت خودش ثبت می‌کند. خریدار همان نسخه را انتخاب و سفارش می‌سازد.",
          sourcedTitle: "تأمین کتاب",
          sourcedBody:
            "برای کتابی که در بازار نیست، دانشجوی تأییدشده درخواست ثبت می‌کند. مدیریت تأمین‌کننده و پیشنهاد واقعی ثبت می‌کند و خریدار پیشنهاد را می‌پذیرد.",
          shipped: "موجودی و قیمت از سرور",
          verified: "فروش فقط برای دانشجوی تأییدشده",
          noFake: "بدون پرداخت یا موفقیت جعلی",
          c2cPoint1: "آگهی با عکس واقعی نسخه و یادداشت ایرادها",
          c2cPoint2: "یک سفارش برای هر آگهی، بدون پذیرش ساختگی فروشنده",
          c2cPoint3: "تلفن‌ها فقط پس از تأیید واقعی پرداخت",
          sourcedPoint1: "درخواست با سقف بودجه و توضیح",
          sourcedPoint2: "پیشنهاد با قیمت، تعداد و انقضای مشخص",
          sourcedPoint3: "پذیرش پیشنهاد توسط خریدار، نه فرم عمومی",
          step1: "کتاب یا نسخه را در کاتالوگ پیدا کنید",
          step2: "آگهی واقعی را با عکس و وضعیت سلامت بررسی کنید",
          step3: "سفارش بسازید؛ پرداخت فقط در صورت فعال بودن ارائه‌دهنده",
          step4: "تحویل را تأیید کنید و در صورت مشکل، اختلاف یا بازپرداخت باز کنید",
          step5: "خریدار و فروشنده فقط در محدودهٔ سفارش خودشان عمل می‌کنند",
          principles: "اصول محصول",
          p1Title: "کاتالوگ واقعی",
          p1Body: "کتاب، نسخه، ناشر و شابک از API کاتالوگ؛ بدون کارت ساختگی.",
          p2Title: "آگهی واقعی",
          p2Body: "هر آگهی به نسخه، فروشنده، وضعیت و تصویر واقعی متصل است.",
          p3Title: "پرداخت بسته",
          p3Body: "تا فعال‌سازی ارائه‌دهندهٔ تأییدشده، پرداخت واقعی انجام نمی‌شود.",
          p4Title: "نقش‌محور",
          p4Body: "مهمان، دانشجو، فروشنده و مدیر دسترسی جدا و قابل آزمون دارند.",
          p5Title: "فارسی و انگلیسی",
          p5Body: "راست‌به‌چپ و چپ‌به‌راست واقعی، با تاریخ و مبلغ محلی.",
          p6Title: "دو پالت برند",
          p6Body: "Arctic Ice و Midnight Emerald، هر دو تیره‌محور و قابل تعویض.",
        }
      : {
          eyebrow: "About CampusBook",
          title: "The university book market, running on real data",
          lede:
            "CampusBook is a new interface for the university book market: a live catalog, student listings, student verification and a sourcing flow. Every number and state comes from the existing API, and no success is faked.",
          browse: "Browse the catalog",
          sourcing: "Request a sourced book",
          railTitle: "Seven objects in orbit",
          railBody:
            "The identity is built from seven scientific and academic objects: gear, open book, geometry, chemistry flask, black hole, chip and classical statue. They orbit a 3D ellipse on the home hero.",
          realTitle: "What is actually real?",
          realLede: "This interface only shows what the current backend truly provides.",
          processTitle: "How does a trade work?",
          processLede:
            "The C2C flow starts with a student listing. The order is created as awaiting payment, and contact details stay hidden until payment is genuinely verified.",
          splitTitle: "Two independent paths",
          splitLede:
            "The student C2C market and book sourcing are separate flows with separate inventory, price and status. The interface never merges them.",
          honestyTitle: "Transparency about gaps",
          honestyBody:
            "Chat, support tickets, ratings and reviews, wishlists and session management have no endpoint in the current backend. Instead of inventing data or fake success, these pages show an explicit no-API state and point to real follow-up paths.",
          honestyAction: "See the dependency status",
          ctaTitle: "Ready to explore?",
          ctaBody: "Start from the catalog, or post a sourcing request if the book is not in the market.",
          c2cTitle: "Student market (C2C)",
          c2cBody:
            "A verified student lists the physical copy with real photos, condition and their own price. The buyer chooses that copy and creates the order.",
          sourcedTitle: "Book sourcing",
          sourcedBody:
            "For a book that is not in the market, a verified student opens a request. Admin records a real supplier and offer; the buyer accepts the offer.",
          shipped: "Inventory and price from the server",
          verified: "Publishing only for verified students",
          noFake: "No fake payment or success",
          c2cPoint1: "Real photos of the exact copy and defect notes",
          c2cPoint2: "One order per listing, with no invented seller acceptance",
          c2cPoint3: "Phone numbers only after real payment verification",
          sourcedPoint1: "A request with budget cap and description",
          sourcedPoint2: "An offer with price, quantity and explicit expiry",
          sourcedPoint3: "Buyer acceptance creates the order, not a public form",
          step1: "Find the book or edition in the catalog",
          step2: "Inspect the real listing, photos and condition",
          step3: "Create the order; payment only if a provider is enabled",
          step4: "Confirm delivery, or open a dispute or refund if something is wrong",
          step5: "Buyer and seller only act inside their own order",
          principles: "Product principles",
          p1Title: "Live catalog",
          p1Body: "Books, editions, publishers and ISBN come from the catalog API.",
          p2Title: "Real listings",
          p2Body: "Each listing is tied to an edition, seller, status and real image.",
          p3Title: "Fail-closed payment",
          p3Body: "Until an approved provider is enabled, real payment cannot occur.",
          p4Title: "Role-aware",
          p4Body: "Guest, student, seller and admin access are separately testable.",
          p5Title: "Persian and English",
          p5Body: "True RTL and LTR, with localized dates and amounts.",
          p6Title: "Two brand palettes",
          p6Body: "Arctic Ice and Midnight Emerald, both dark-first and switchable.",
        };

  const principles = [
    {
      icon: <BookOpen size={20} />,
      title: copy.p1Title,
      body: copy.p1Body,
    },
    {
      icon: <PackageSearch size={20} />,
      title: copy.p2Title,
      body: copy.p2Body,
    },
    {
      icon: <LockKeyhole size={20} />,
      title: copy.p3Title,
      body: copy.p3Body,
    },
    {
      icon: <ShieldCheck size={20} />,
      title: copy.p4Title,
      body: copy.p4Body,
    },
    {
      icon: <FileSearch size={20} />,
      title: copy.p5Title,
      body: copy.p5Body,
    },
    {
      icon: <Sparkles size={20} />,
      title: copy.p6Title,
      body: copy.p6Body,
    },
  ];

  const steps = [copy.step1, copy.step2, copy.step3, copy.step4, copy.step5];

  return (
    <div className="route-view about-page container">
      <section className="about-hero">
        <div className="about-hero-copy">
          <Badge tone="accent" dot>
            {copy.eyebrow}
          </Badge>
          <h1>{copy.title}</h1>
          <p className="page-lede">{copy.lede}</p>
          <div className="hero-actions">
            <Link to="/catalog" className="btn btn-primary btn-lg">
              {copy.browse} <ArrowUpRight size={17} />
            </Link>
            <Link to="/sourcing" className="btn btn-secondary btn-lg">
              {copy.sourcing}
            </Link>
          </div>
          <div className="about-facts">
            <span>
              <strong>۷</strong> {lang === "fa" ? "شیء مداری" : "orbit objects"}
            </span>
            <span>
              <strong>۲</strong> {lang === "fa" ? "پالت برند" : "brand palettes"}
            </span>
            <span>
              <strong>۰</strong> {lang === "fa" ? "موفقیت جعلی" : "invented successes"}
            </span>
          </div>
        </div>
        <div className="about-orbit-art" aria-hidden="true">
          <div className="about-orbit-ring ring-a" />
          <div className="about-orbit-ring ring-b" />
          <div className="about-orbit-core">
            <Landmark size={30} />
          </div>
          {ORBIT_ASSETS.map((asset, index) => (
            <span key={asset.src} className={`about-orbit-node node-${index + 1}`}>
              <img src={asset.src} alt="" loading="lazy" decoding="async" />
              <em>{lang === "fa" ? asset.fa : asset.en}</em>
            </span>
          ))}
        </div>
      </section>

      <Reveal>
        <SectionHeading
          eyebrow={copy.principles}
          title={copy.realTitle}
          description={copy.realLede}
        />
        <div className="about-principles">
          {principles.map((item) => (
            <article key={item.title} className="about-principle-card">
              <span className="about-principle-icon">{item.icon}</span>
              <h3>{item.title}</h3>
              <p>{item.body}</p>
            </article>
          ))}
        </div>
      </Reveal>

      <Reveal>
        <SectionHeading
          eyebrow={lang === "fa" ? "جریان واقعی" : "Real flow"}
          title={copy.processTitle}
          description={copy.processLede}
        />
        <ol className="about-flow">
          {steps.map((step, index) => (
            <li key={step}>
              <span className="about-flow-num">{index + 1}</span>
              <p>{step}</p>
            </li>
          ))}
        </ol>
      </Reveal>

      <Reveal>
        <SectionHeading title={copy.splitTitle} description={copy.splitLede} />
        <div className="about-split">
          <article className="about-split-card c2c">
            <span className="about-split-mark">
              <Handshake size={22} />
            </span>
            <Badge tone="info">{lang === "fa" ? "دانشجو به دانشجو" : "Student to student"}</Badge>
            <h3>{copy.c2cTitle}</h3>
            <p>{copy.c2cBody}</p>
            <ul>
              <li>{copy.c2cPoint1}</li>
              <li>{copy.c2cPoint2}</li>
              <li>{copy.c2cPoint3}</li>
            </ul>
            <Link to="/search?tab=listings" className="btn btn-secondary btn-sm">
              {lang === "fa" ? "دیدن آگهی‌ها" : "Browse listings"}
            </Link>
          </article>
          <article className="about-split-card sourced">
            <span className="about-split-mark">
              <Truck size={22} />
            </span>
            <Badge tone="accent">{lang === "fa" ? "تأمین‌محور" : "Sourced"}</Badge>
            <h3>{copy.sourcedTitle}</h3>
            <p>{copy.sourcedBody}</p>
            <ul>
              <li>{copy.sourcedPoint1}</li>
              <li>{copy.sourcedPoint2}</li>
              <li>{copy.sourcedPoint3}</li>
            </ul>
            <Link to="/sourcing" className="btn btn-secondary btn-sm">
              {lang === "fa" ? "ثبت درخواست" : "Open a request"}
            </Link>
          </article>
        </div>
      </Reveal>

      <Reveal>
        <div className="about-trust-band">
          <div className="about-trust-copy">
            <span className="eyebrow">{lang === "fa" ? "بدون نمایش ساختگی" : "No theatre"}</span>
            <h2>{copy.honestyTitle}</h2>
            <p>{copy.honestyBody}</p>
            <Link to="/support" className="btn btn-secondary btn-sm">
              {copy.honestyAction} <ArrowUpRight size={14} />
            </Link>
          </div>
          <div className="about-trust-points">
            <span>
              <ShieldCheck size={16} /> {copy.shipped}
            </span>
            <span>
              <BookOpenCheck size={16} /> {copy.verified}
            </span>
            <span>
              <LockKeyhole size={16} /> {copy.noFake}
            </span>
          </div>
        </div>
      </Reveal>

      <Reveal>
        <div className="about-cta">
          <div>
            <h2>{copy.ctaTitle}</h2>
            <p>{copy.ctaBody}</p>
          </div>
          <div className="hero-actions">
            <Link to="/catalog" className="btn btn-primary">
              {copy.browse}
            </Link>
            <Link to="/support" className="btn btn-ghost">
              {t("nav.support")}
            </Link>
          </div>
        </div>
      </Reveal>
    </div>
  );
}

type FaqItem = { q: string; a: string };

export function SupportPage() {
  const { t, lang } = useI18n();
  useDocumentTitle(lang === "fa" ? "پشتیبانی" : "Support");

  const copy =
    lang === "fa"
      ? {
          eyebrow: "راهنمای واقعی",
          title: "پشتیبانی و مسیرهای پیگیری",
          lede:
            "پاسخ‌های زیر از رفتار واقعی API و جریان سفارش ساخته شده‌اند. تیکت پشتیبانی endpoint ندارد؛ به‌جای فرم غیرفعال، مسیرهای واقعی پیگیری را نشان می‌دهیم.",
          quickTitle: "از کجا شروع کنم؟",
          quickLede: "بر اساس مشکلی که دارید، مسیر درست را انتخاب کنید.",
          faqTitle: "پرسش‌های متداول",
          faqLede: "هر پاسخ با محدودیت‌های واقعی بک‌اند هم‌خوان است.",
          ticketTitle: "تیکت پشتیبانی",
          whatTitle: "وقتی پیگیری می‌کنید چه چیزی آماده داشته باشید",
          what1: "شناسهٔ سفارش یا درخواست تأمین",
          what2: "شماره موبایل حساب و نام نمایشی",
          what3: "توضیح کوتاه و قابل بازتولید از مشکل",
          what4: "تصویر یا فایل فقط از مسیر آپلود واقعی همان بخش",
          deadline:
            "هیچ زمان پاسخ‌گویی یا SLAای در API وجود ندارد؛ بنابراین عدد یا وعدهٔ زمانی نمایش نمی‌دهیم.",
        }
      : {
          eyebrow: "Grounded guidance",
          title: "Support and real follow-up paths",
          lede:
            "The answers below come from the actual API behaviour and order flow. Support ticketing has no endpoint, so instead of a disabled form we show the paths that genuinely exist.",
          quickTitle: "Where should I start?",
          quickLede: "Choose the path that matches the problem.",
          faqTitle: "Frequently asked questions",
          faqLede: "Every answer is aligned with the real backend limits.",
          ticketTitle: "Support ticket",
          whatTitle: "What to have ready when you follow up",
          what1: "The order or sourcing request ID",
          what2: "Your account mobile number and display name",
          what3: "A short, reproducible description of the issue",
          what4: "Images or files only through the real upload path for that section",
          deadline:
            "No response time or SLA exists in the API, so we show no invented number or promise.",
        };

  const quickPaths = [
    {
      icon: <ReceiptText size={20} />,
      title: lang === "fa" ? "سفارش و پرداخت" : "Order and payment",
      body:
        lang === "fa"
          ? "وضعیت سفارش و پرداخت را در جزئیات سفارش ببینید. تأیید پرداخت فقط از پاسخ سرور می‌آید."
          : "Track order and payment state in the order detail. Payment verification only comes from the server response.",
      to: "/account/orders",
      action: lang === "fa" ? "سفارش‌ها" : "Orders",
    },
    {
      icon: <Wallet size={20} />,
      title: lang === "fa" ? "بازپرداخت" : "Refund",
      body:
        lang === "fa"
          ? "درخواست بازپرداخت فقط برای خریدار و از سفارش باز است؛ مدیریت آن را بررسی و پردازش می‌کند."
          : "A refund request is buyer-only and starts from the order; admin decides and processes it.",
      to: "/account/orders",
      action: lang === "fa" ? "رفتن به سفارش" : "Go to orders",
    },
    {
      icon: <ShieldCheck size={20} />,
      title: lang === "fa" ? "تأیید دانشجویی" : "Student verification",
      body:
        lang === "fa"
          ? "مدرک دانشجویی را بارگذاری کنید و وضعیت بررسی را همان‌جا ببینید. انتشار آگهی نیازمند تأیید است."
          : "Upload the student document and track review status there. Publishing a listing requires approval.",
      to: "/account/verification",
      action: lang === "fa" ? "تأیید هویت" : "Verification",
    },
    {
      icon: <PackageSearch size={20} />,
      title: lang === "fa" ? "تأمین کتاب" : "Book sourcing",
      body:
        lang === "fa"
          ? "درخواست تأمین را ثبت یا لغو کنید و پیشنهادهای واقعی را ببینید. پذیرش پیشنهاد سفارش می‌سازد."
          : "Create or cancel a sourcing request and review real offers. Accepting an offer creates the order.",
      to: "/sourcing",
      action: lang === "fa" ? "تأمین" : "Sourcing",
    },
  ];

  const faqs: FaqItem[] =
    lang === "fa"
      ? [
          {
            q: "چرا نمی‌توانم آگهی منتشر کنم؟",
            a: "انتشار آگهی فقط برای دانشجوی تأییدشده مجاز است. اگر تأیید نشده‌اید، از صفحهٔ تأیید دانشجویی مدرک را بارگذاری کنید. آگهی ابتدا پیش‌نویس ساخته می‌شود و پس از انتشار واقعی در بازار دیده می‌شود.",
          },
          {
            q: "چرا پرداخت انجام نمی‌شود؟",
            a: "پرداخت واقعی تا زمان فعال‌سازی ارائه‌دهندهٔ تأییدشده بسته است. رابط هیچ پرداخت موفق یا تأییدشده‌ای را قبل از پاسخ واقعی سرور نشان نمی‌دهد. سفارش C2C در وضعیت انتظار پرداخت ساخته می‌شود.",
          },
          {
            q: "چطور سفارش را لغو کنم؟",
            a: "در جزئیات سفارش، درخواست لغو با دلیل ثبت کنید. اگر نیاز به بررسی مدیریت داشته باشد، سفارش به وضعیت بررسی لغو می‌رود. لغو خودکار یا موفقیت فوری وجود ندارد.",
          },
          {
            q: "اگر کتاب ایراد داشته باشد چه کنم؟",
            a: "پس از تحویل، در جزئیات سفارش اختلاف باز کنید و توضیح بدهید. مدیریت اختلاف را بررسی و در صورت نیاز بازپرداخت کامل صادر می‌کند. نتیجه از پاسخ سرور خوانده می‌شود.",
          },
          {
            q: "اطلاعات تماس فروشنده کجاست؟",
            a: "شمارهٔ تماس فقط پس از تأیید واقعی پرداخت و در محدودهٔ همان سفارش برای طرفین نمایش داده می‌شود. پیش از آن، اطلاعات خصوصی نمایش داده نمی‌شود.",
          },
          {
            q: "تفاوت بازار دانشجویی و تأمین چیست؟",
            a: "در بازار C2C، یک دانشجو نسخهٔ فیزیکی مشخص را می‌فروشد. در تأمین، برای کتاب ناموجود درخواست ثبت می‌شود و مدیریت پیشنهاد تأمین می‌سازد. این دو جریان موجودی و وضعیت جدا دارند.",
          },
          {
            q: "چرا چت یا تیکت پشتیبانی ندارید؟",
            a: "بک‌اند فعلی هیچ endpoint برای room چت، پیام خصوصی سفارش یا تیکت پشتیبانی ندارد. نمایش چت ساختگی یا صندوق پشتیبانی جعلی، اطلاعات نادرست می‌دهد؛ بنابراین این قابلیت‌ها با وضعیت صریح «بدون API» مستند شده‌اند.",
          },
          {
            q: "چطور می‌توانم علاقه‌مندی یا نظر ثبت کنم؟",
            a: "این قابلیت‌ها در بک‌اند فعلی مدل یا endpoint ندارند. صفحهٔ مربوطه وضعیت بدون API را نشان می‌دهد. تنها بازخورد قابل ثبت در حال حاضر، اختلاف سفارش، لغو و اعلان‌ها است.",
          },
        ]
      : [
          {
            q: "Why can I not publish a listing?",
            a: "Publishing is allowed only for a verified student. If you are not verified, upload your document on the student verification page. The listing starts as a draft and only appears in the market after real publication.",
          },
          {
            q: "Why does payment not complete?",
            a: "Real payment stays fail-closed until an approved provider is enabled. The interface never shows a successful or verified payment before the real server response. The C2C order is created as awaiting payment.",
          },
          {
            q: "How do I cancel an order?",
            a: "From the order detail, submit a cancellation request with a reason. If admin review is needed, the order moves to cancellation review. There is no automatic cancellation or instant success.",
          },
          {
            q: "What if the book has a problem?",
            a: "After delivery, open a dispute from the order detail with a clear explanation. Admin reviews it and can issue a full refund when appropriate. The outcome is read from the server response.",
          },
          {
            q: "Where is the seller's contact information?",
            a: "Phone numbers are shown only after real payment verification and only to the parties of that order. Before that, private data stays hidden.",
          },
          {
            q: "What is the difference between C2C and sourcing?",
            a: "In the C2C market, one student sells a specific physical copy. In sourcing, a request is opened for a missing book and admin creates a supply offer. The two flows have separate inventory and status.",
          },
          {
            q: "Why is there no chat or support ticket?",
            a: "The current backend has no endpoint for a chat room, private order messages or support tickets. Showing fake chat or a fake support desk would be misleading, so these capabilities are documented with an explicit no-API state.",
          },
          {
            q: "How do I add a favourite or a review?",
            a: "These capabilities have no model or endpoint in the current backend. Their pages show the no-API state. The only feedback paths that currently exist are order disputes, cancellation requests and notifications.",
          },
        ];

  return (
    <div className="route-view support-page container">
      <PageHeader
        eyebrow={copy.eyebrow}
        title={copy.title}
        description={copy.lede}
        actions={
          <Link to="/account/orders" className="btn btn-primary">
            {lang === "fa" ? "سفارش‌های من" : "My orders"} <ArrowUpRight size={15} />
          </Link>
        }
      />

      <section className="support-quick">
        <SectionHeading title={copy.quickTitle} description={copy.quickLede} />
        <div className="support-quick-grid">
          {quickPaths.map((path) => (
            <article key={path.title} className="support-quick-card">
              <span className="support-quick-icon">{path.icon}</span>
              <h3>{path.title}</h3>
              <p>{path.body}</p>
              <Link to={path.to} className="text-link">
                {path.action} <ArrowUpRight size={13} />
              </Link>
            </article>
          ))}
        </div>
      </section>

      <section className="support-faq">
        <SectionHeading title={copy.faqTitle} description={copy.faqLede} />
        <div className="faq-list">
          {faqs.map((item, index) => (
            <details key={item.q} className="faq-item" open={index === 0}>
              <summary>
                <CircleHelp size={17} />
                <span>{item.q}</span>
                <span className="faq-chevron" aria-hidden="true">
                  +
                </span>
              </summary>
              <p>{item.a}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="support-ticket">
        <UnavailableState
          title={t("support.unavailableTitle")}
          body={t("support.unavailableBody")}
          action={
            <div className="ticket-actions">
              <Link to="/account/orders" className="btn btn-secondary btn-sm">
                {lang === "fa" ? "پیگیری از سفارش" : "Follow up from an order"}
              </Link>
              <Link to="/account/notifications" className="btn btn-ghost btn-sm">
                {lang === "fa" ? "اعلان‌ها" : "Notifications"}
              </Link>
            </div>
          }
        />
        <aside className="support-checklist">
          <div className="info-card-head">
            <Info size={17} />
            <h3>{copy.whatTitle}</h3>
          </div>
          <ol>
            <li>{copy.what1}</li>
            <li>{copy.what2}</li>
            <li>{copy.what3}</li>
            <li>{copy.what4}</li>
          </ol>
          <InlineNote tone="warn">{copy.deadline}</InlineNote>
        </aside>
      </section>

      <section className="support-links">
        <Link to="/about" className="support-link-card">
          <Landmark size={20} />
          <div>
            <strong>{lang === "fa" ? "درباره کمپس‌بوک" : "About CampusBook"}</strong>
            <span>{lang === "fa" ? "اصول و مسیرهای محصول" : "Principles and product paths"}</span>
          </div>
          <ArrowUpRight size={15} />
        </Link>
        <Link to="/account/verification" className="support-link-card">
          <ShieldCheck size={20} />
          <div>
            <strong>{lang === "fa" ? "تأیید دانشجویی" : "Student verification"}</strong>
            <span>{lang === "fa" ? "شرط انتشار آگهی" : "The publishing requirement"}</span>
          </div>
          <ArrowUpRight size={15} />
        </Link>
        <Link to="/sourcing" className="support-link-card">
          <PackageSearch size={20} />
          <div>
            <strong>{lang === "fa" ? "تأمین کتاب" : "Book sourcing"}</strong>
            <span>{lang === "fa" ? "درخواست و پیشنهاد واقعی" : "Real requests and offers"}</span>
          </div>
          <ArrowUpRight size={15} />
        </Link>
      </section>
    </div>
  );
}

export function CommunityChatPage() {
  const { t, lang } = useI18n();
  useDocumentTitle(lang === "fa" ? "چت عمومی" : "Community chat");

  return (
    <div className="route-view community-page container">
      <PageHeader
        eyebrow={lang === "fa" ? "فضای عمومی" : "Public space"}
        title={lang === "fa" ? "چت عمومی کمپس‌بوک" : "CampusBook community chat"}
        description={
          lang === "fa"
            ? "یک room عمومی برای گفت‌وگوی دانشجویان دربارهٔ کتاب‌ها، بدون پیام خصوصی سفارش. این قابلیت در بک‌اند فعلی هیچ endpoint ندارد."
            : "A single public room for students to talk about books, separate from private order chat. This capability has no endpoint in the current backend."
        }
      />
      <UnavailableState
        title={t("chat.unavailableTitle")}
        body={t("chat.unavailableBody")}
        action={
          <div className="ticket-actions">
            <Link to="/catalog" className="btn btn-primary btn-sm">
              {lang === "fa" ? "گشت در کاتالوگ" : "Browse the catalog"}
            </Link>
            <Link to="/discover" className="btn btn-secondary btn-sm">
              {lang === "fa" ? "دنیای غیردرسی" : "Beyond coursework"}
            </Link>
            <Link to="/support" className="btn btn-ghost btn-sm">
              {t("nav.support")}
            </Link>
          </div>
        }
      />
      <div className="community-notes">
        <article>
          <MessageSquareOff size={20} />
          <h3>{lang === "fa" ? "چرا چت ساخته نشد؟" : "Why was chat not built?"}</h3>
          <p>
            {lang === "fa"
              ? "هیچ مدل room، پیام، واکنش یا moderation در بک‌اند وجود ندارد. یک چت نمایشی نمی‌تواند پیام واقعی را ذخیره کند و اعتماد کاربر را خدشه‌دار می‌کند."
              : "There is no room, message, reaction or moderation model in the backend. A demo chat could not store real messages and would break user trust."}
          </p>
        </article>
        <article>
          <LockKeyhole size={20} />
          <h3>{lang === "fa" ? "چت خصوصی سفارش" : "Private order chat"}</h3>
          <p>
            {lang === "fa"
              ? "گفت‌وگوی خصوصی هر سفارش هم endpoint ندارد. مسیر فعلی پیگیری، اختلاف سفارش، درخواست لغو و اعلان‌هاست."
              : "Private chat per order also has no endpoint. The current follow-up paths are order disputes, cancellation requests and notifications."}
          </p>
        </article>
        <article>
          <Headphones size={20} />
          <h3>{lang === "fa" ? "جایگزین‌های واقعی" : "Real alternatives"}</h3>
          <p>
            {lang === "fa"
              ? "برای مشکل سفارش از جزئیات سفارش اقدام کنید. برای پرسش عمومی، FAQ پشتیبانی پاسخ‌های مبتنی بر رفتار واقعی API دارد."
              : "Act from the order detail for an order issue. For general questions, the support FAQ answers from real API behaviour."}
          </p>
        </article>
      </div>
      <div className="community-cta">
        <Link to="/support" className="btn btn-secondary">
          {lang === "fa" ? "خواندن راهنمای پشتیبانی" : "Read the support guide"}
        </Link>
        <Link to="/catalog" className="btn btn-primary">
          {lang === "fa" ? "کاتالوگ کتاب‌ها" : "Book catalog"}
        </Link>
      </div>
    </div>
  );
}

export function PublicProfilePage() {
  const { t, lang } = useI18n();
  const { username } = useParams();
  useDocumentTitle(lang === "fa" ? "پروفایل عمومی" : "Public profile");

  return (
    <div className="route-view profile-unavailable-page container narrow">
      <PageHeader
        eyebrow={lang === "fa" ? "پروفایل عمومی" : "Public profile"}
        title={
          username
            ? lang === "fa"
              ? `پروفایل ${username}`
              : `Profile ${username}`
            : lang === "fa"
              ? "پروفایل عمومی"
              : "Public profile"
        }
        description={
          lang === "fa"
            ? "پاسخ آگهی فقط نام نمایشی و وضعیت تأیید فروشنده را برمی‌گرداند. سابقهٔ معامله، امتیاز و تاریخچهٔ عمومی در API نیست."
            : "Listing responses expose only a display name and seller verification flag. Deal history, ratings and public timeline are not in the API."
        }
      />
      <UnavailableState
        title={t("profile.unavailableTitle")}
        body={t("profile.unavailableBody")}
        action={
          <div className="ticket-actions">
            <Link to="/catalog" className="btn btn-primary btn-sm">
              {lang === "fa" ? "بازگشت به کاتالوگ" : "Back to catalog"}
            </Link>
            <Link to="/support" className="btn btn-secondary btn-sm">
              {t("nav.support")}
            </Link>
          </div>
        }
      />
      <div className="profile-facts">
        <article>
          <UserRoundSearch size={20} />
          <h3>{lang === "fa" ? "چه چیزی در دسترس است؟" : "What is available?"}</h3>
          <p>
            {lang === "fa"
              ? "نام نمایشی، وضعیت تأیید و اطلاعات واقعی آگهی در همان صفحهٔ آگهی دیده می‌شود. هیچ داده‌ای از این فراتر ساخته نمی‌شود."
              : "Display name, verification state and real listing details are visible on the listing page itself. Nothing beyond that is fabricated."}
          </p>
        </article>
        <article>
          <ShieldCheck size={20} />
          <h3>{lang === "fa" ? "حریم خصوصی" : "Privacy"}</h3>
          <p>
            {lang === "fa"
              ? "شمارهٔ تماس و اطلاعات خصوصی فقط پس از تأیید واقعی پرداخت و فقط برای طرفین سفارش قابل مشاهده است."
              : "Phone and private data are visible only after real payment verification and only to the parties of the order."}
          </p>
        </article>
      </div>
      <div className="profile-back">
        <Link to="/catalog" className="btn btn-secondary">
          {lang === "fa" ? "کاتالوگ" : "Catalog"} <ArrowUpRight size={15} />
        </Link>
      </div>
    </div>
  );
}

export function NotFoundPage() {
  const { t, lang } = useI18n();
  useDocumentTitle(lang === "fa" ? "صفحه پیدا نشد" : "Page not found");

  return (
    <div className="route-view not-found-page container">
      <div className="not-found-art" aria-hidden="true">
        <div className="nf-ring ring-one" />
        <div className="nf-ring ring-two" />
        <div className="nf-ring ring-three" />
        <span className="nf-node node-a">
          <img src="/assets/orbit-book.png" alt="" loading="lazy" decoding="async" />
        </span>
        <span className="nf-node node-b">
          <img src="/assets/orbit-math.png" alt="" loading="lazy" decoding="async" />
        </span>
        <span className="nf-node node-c">
          <img src="/assets/orbit-blackhole.png" alt="" loading="lazy" decoding="async" />
        </span>
        <strong className="nf-code">404</strong>
      </div>
      <div className="not-found-copy">
        <Badge tone="warning">{lang === "fa" ? "خارج از مدار" : "Outside the orbit"}</Badge>
        <h1>{t("common.notFoundTitle")}</h1>
        <p>{t("common.notFoundBody")}</p>
        <div className="hero-actions">
          <Link to="/" className="btn btn-primary btn-lg">
            {t("common.backToHome")}
          </Link>
          <Link to="/search" className="btn btn-secondary btn-lg">
            <Compass size={16} /> {t("nav.search")}
          </Link>
        </div>
        <div className="not-found-links">
          <Link to="/catalog">{t("nav.catalog")}</Link>
          <Link to="/discover">{t("nav.discover")}</Link>
          <Link to="/sourcing">{t("nav.sourcing")}</Link>
          <Link to="/support">{t("nav.support")}</Link>
        </div>
      </div>
    </div>
  );
}
