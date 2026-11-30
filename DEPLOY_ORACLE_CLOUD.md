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

## 2. Install Node.js 20+, LibreOffice & Caddy
```bash
sudo apt update && sudo apt upgrade -y
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs libreoffice-writer libreoffice-calc libreoffice-impress build-essential python3 caddy
sudo npm install -g pm2
```

---

## 3. Deploy Printdock
```bash
git clone <your-repo-url> /opt/printdock
cd /opt/printdock
npm install
cp .env.example .env  # or create .env with strong SESSION_SECRET, ADMIN_SECRET_PATH, ADMIN_PASSWORD
npx prisma generate
npx prisma db push
npx tsx prisma/seed.ts
npm run build

# Start with PM2 and auto-start on reboot
pm2 start npm --name printdock -- start
pm2 save
pm2 startup
```

---

## 4. Configure Caddy (Auto HTTPS + Unlimited Tus Upload Size)
Edit `/etc/caddy/Caddyfile`:
```caddyfile
yourdomain.in {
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

## 5. Production `.env` Checklist
- `SESSION_SECRET`: random 64-character secret
- `ADMIN_SECRET_PATH`: change from `control-vault-77` to your own secret path
- `ADMIN_USERNAME` & `ADMIN_PASSWORD`: strong password
- `NEXT_PUBLIC_APP_URL`: `https://yourdomain.in`
