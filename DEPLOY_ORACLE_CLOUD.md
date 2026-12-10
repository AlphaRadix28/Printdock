# Deploying Printdock for ₹0/month on Oracle Cloud Always-Free VM

Oracle Cloud's Always-Free ARM instance gives you **4 OCPUs, 24GB RAM, and 200GB persistent disk** — zero sleep, plenty of RAM for LibreOffice Office-to-PDF conversion, and enough disk for 10+ print shops handling up to 1GB per order.

---

## 1. Provision VM (Ubuntu 22.04 / 24.04 ARM64)
1. Create an Oracle Cloud Free Tier account (Mumbai / Hyderabad region).
2. Create a Compute Instance:
   - Image: **Ubuntu 22.04 Minimal aarch64** (or 24.04)
   - Shape: **VM.Standard.A1.Flex** → 4 OCPUs, 24GB RAM
   - Boot Volume: **150–200 GB** (free up to 200GB total!)
3. In Oracle Virtual Cloud Network (VCN) Security List, open ingress TCP ports:
   - `22` (SSH), `80` (HTTP), `443` (HTTPS)
4. Also open firewall inside Ubuntu:
   ```bash
   sudo ufw allow 22,80,443/tcp
   sudo ufw enable
   ```

---

## 2. Install Node.js 22+, LibreOffice & Caddy
```bash
sudo apt update && sudo apt upgrade -y
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs libreoffice-writer libreoffice-calc libreoffice-impress build-essential python3 caddy
sudo npm install -g pm2
```

---

## 3. Prevent Out-of-Memory Crashes (Important on 1GB Micro VMs)
If you use Oracle's `VM.Standard.E2.1.Micro` (1GB RAM) instead of `VM.Standard.A1.Flex` (24GB RAM), `npm run build` and LibreOffice will OOM-crash without swap. Add a 4GB swap file once:
```bash
sudo fallocate -l 4G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```
*(Also use `pm2` or Docker instead of running `npm start` directly in an SSH shell, otherwise closing SSH kills the process.)*

---

## 4. Deploy Printdock
```bash
git clone <your-repo-url> /opt/printdock
cd /opt/printdock
npm install
cp .env.example .env  # set SESSION_SECRET, ADMIN_SECRET_PATH, ADMIN_PASSWORD, NEXT_PUBLIC_APP_URL="https://printdock.tech"
npx prisma generate
npx prisma db push
npx tsx prisma/seed.ts
NODE_OPTIONS="--max-old-space-size=1024" npm run build

# Start with PM2 (auto-restarts on crash/reboot & keeps running after SSH exit)
NODE_OPTIONS="--max-old-space-size=768" pm2 start npm --name printdock --max-memory-restart 700M -- start
pm2 save
pm2 startup
```

---

## 4. Configure Caddy (Auto HTTPS + Unlimited Tus Upload Size)
Edit `/etc/caddy/Caddyfile`:
```caddyfile
www.printdock.tech {
    redir https://printdock.tech{uri} permanent
}

printdock.tech {
    request_body {
        max_size 1100MB
    }
    reverse_proxy localhost:3000
}
```
Reload Caddy:
```bash
sudo systemctl reload caddy
```

---

## 5. Point `printdock.tech` DNS & Cloudflare Free CDN / Proxy
1. Add `printdock.tech` to **Cloudflare Free** and update nameservers at your domain registrar.
2. In Cloudflare **DNS → Records**, add:
   - `A` record: `@` → `<YOUR_SERVER_PUBLIC_IP>` (Proxied / Orange Cloud)
   - `CNAME` record: `www` → `printdock.tech` (Proxied / Orange Cloud)
3. Enable **SSL/TLS → Full (strict)** (Caddy auto-provisions Let's Encrypt TLS on your VM).
4. Enable **Speed → Optimization → Brotli** & **Network → HTTP/3 (with QUIC)** so Indian customers hit nearby Mumbai/Delhi/Chennai edge POPs for fast JS/CSS/HTML loads.
5. No paid plan needed for large 1GB uploads: Printdock's adaptive TUS chunking sends **2MB–12MB** chunks, comfortably below Cloudflare Free's 100MB per-request limit, and automatically respects `CF-Connecting-IP` and `X-Forwarded-Proto`.

---

## 6. Production `.env` & Firewall Hardening Checklist
- `SESSION_SECRET`: random 64-character secret (`openssl rand -hex 32`) — app refuses to sign sessions in production if left at placeholder
- `ADMIN_SECRET_PATH`: random unguessable URL path (do NOT leave `control-vault-77` in production)
- `ADMIN_USERNAME` & `ADMIN_PASSWORD`: strong credentials, plus `DISABLE_HARDCODED_ADMINS="true"`
- `ADMIN_CONTACT_EMAIL`: `support@printdock.tech`
- `NEXT_PUBLIC_APP_URL`: `https://printdock.tech`
- Lock down origin HTTP/HTTPS (80/443) in Oracle VCN Security List to **Cloudflare IPv4/IPv6 ranges only** so attackers cannot bypass Cloudflare and spoof `CF-Connecting-IP` rate-limit headers directly against your VM IP.
