# Printdock 🖨️

> **Fast, privacy-first QR code upload and live print queue system designed for modern print and Xerox shops.**

Printdock solves the everyday bottleneck at local copy shops. Instead of having customers crowd around the counter transferring files over WhatsApp, Bluetooth, or pen drives (which risks personal privacy and infects shop computers with malware), customers simply scan a counter QR code, upload documents directly, and send print jobs to the shopkeeper's live queue.

---

## ⚡ Key Features

* **📱 Zero-App QR Upload**
  Customers scan a table or counter QR code using any smartphone camera and upload documents instantly without downloading an app or creating an account.

* **🚀 Resumable Chunked Uploads (TUS Protocol)**
  Reliably handles standard PDFs, high-res photos, and multi-file project submissions up to 1GB over unpredictable mobile networks with automatic resume.

* **🪪 Smart 2-in-1 ID Card Arrangement**
  Built-in auto-stitching for Indian identity cards (Aadhaar, PAN, Voter ID, Driving License). Customers upload separate front and back photos, and Printdock automatically composites them onto a single A4 page with cutting guides—eliminating manual Photoshop editing.

* **🖥️ Split-Screen Shopkeeper Dashboard**
  Real-time incoming queue with order priority, color/B&W badges, copy counters, embedded PDF viewer, and one-click native browser print triggering.

* **🔒 Privacy-First Auto-Purge**
  Customer documents are processed securely and automatically purged from the server 30 minutes after completion or rejection, ensuring strict data hygiene.

---

## 🛠️ Tech Stack

* **Framework:** [Next.js 14](https://nextjs.org/) (App Router, Server Actions, API Routes)
* **Language:** [TypeScript](https://www.typescriptlang.org/)
* **Styling:** [Tailwind CSS](https://tailwindcss.com/)
* **Icons:** [Lucide Icons](https://lucide.dev/)
* **Database & ORM:** SQLite with [Prisma ORM](https://www.prisma.io/)
* **Chunked Upload Engine:** [TUS Protocol](https://tus.io/)
* **Document & Image Processing:** [Sharp](https://sharp.pixelplumbing.com/) & [PDF-Lib](https://pdf-lib.js.org/)

---

## 🚀 Getting Started

### Prerequisites

* Node.js 18.x or 20.x
* npm or pnpm

### Installation

1. **Clone the repository:**
   ```bash
   git clone https://github.com/AlphaRadix28/Printdock.git
   cd Printdock
   ```

2. **Install dependencies:**
   ```bash
   npm install
   ```

3. **Configure environment variables:**
   ```bash
   cp .env.example .env
   ```
   *(Update `.env` with your desired port and session secret values)*

4. **Initialize database:**
   ```bash
   npx prisma db push
   npx tsx prisma/seed.ts
   ```

5. **Start development server:**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## 🔒 Security & Privacy Notice

* All customer uploads are temporary and strictly bound to the destination print shop.
* File access tokens and session cookies are cryptographically hashed.
* Uploaded files are automatically deleted after the configured retention window.

---

## 📄 License & Restrictions

Copyright © 2026 Printdock. All rights reserved.  
This source code is proprietary and restricted for authorized pilot testing and evaluation. Unauthorized redistribution, cloning, or commercial re-hosting without express written permission is strictly prohibited.
