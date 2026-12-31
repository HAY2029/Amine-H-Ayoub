import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { fileURLToPath } from "url";
import { componentTagger } from "lovable-tagger";
import { VitePWA } from "vite-plugin-pwa";
import { mcpPlugin } from "@lovable.dev/mcp-js/stacks/supabase/vite";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
import fs from "fs";

/**
 * وحدة افتراضية تُرجع أسماء صور صفحات المصحف (بدون استيراد الصور نفسها).
 * قبلها كان `import.meta.glob(..., { eager: true, query: '?url' })` يُصدِّر نسخة
 * مُهشَّرة من كل صورة (~14 ميغابايت) مع أنّ التطبيق لا يطلبها أبداً — إذ يبني
 * مسارها من المجلد العام /pages، فكان الناتج مثقلاً بلا فائدة.
 */
const QURAN_PAGES_ID = "virtual:quran-page-files";
const RESOLVED_QURAN_PAGES_ID = "\0" + QURAN_PAGES_ID;

const readQuranPageFileNames = (): string[] => {
  try {
    const dir = path.resolve(__dirname, "صفحة قران");
    if (!fs.existsSync(dir)) return [];
    return fs
      .readdirSync(dir)
      .filter((f: string) => /\.(jpe?g|png|webp)$/i.test(f))
      .sort((a: string, b: string) => {
        const na = parseInt(a.match(/\d+/)?.[0] || "0", 10);
        const nb = parseInt(b.match(/\d+/)?.[0] || "0", 10);
        return na - nb || a.localeCompare(b);
      });
  } catch {
    return [];
  }
};

export default defineConfig(({ mode }) => {
  // قراءة .env.local (مثل DATABASE_URL) وتوفيرها لمسارات /api المحلية أثناء التطوير
  const fileEnv = loadEnv(mode, __dirname, "");
  const pickDbUrl = (raw: string | undefined): string => {
    let url = String(raw || "").trim().replace(/^["']+|["']+$/g, "").trim();
    return url.replace(/[?&]ssl=$/, "").trim();
  };
  const envDbUrl = pickDbUrl(fileEnv.DATABASE_URL);
  if (envDbUrl && !process.env.DATABASE_URL) {
    process.env.DATABASE_URL = envDbUrl;
  } else if (process.env.DATABASE_URL) {
    process.env.DATABASE_URL = pickDbUrl(process.env.DATABASE_URL);
  }
  const isAndroidCompat = process.env.VITE_REDMI_A2_COMPAT === "1" || process.env.VITE_ANDROID_COMPAT === "1";
  return ({
  define: {
    __REDMI_A2_COMPAT__: JSON.stringify(process.env.VITE_REDMI_A2_COMPAT === "1"),
  },
  base: mode === "development" ? "/" : process.env.VITE_BASE_URL || "/",
  server: {
    host: "0.0.0.0",
    // 0.0.0.0 يقبل اتصالات من أي جهاز على نفس Wi-Fi (الهاتف عبر IPv4)
    port: 5173,
    strictPort: true,
    hmr: {
      overlay: false,
    },
    warmup: {
      clientFiles: ['./src/main.tsx', './src/App.tsx']
    },
  },
  build: {
    target: isAndroidCompat ? ["chrome61", "es2017"] : undefined,
    cssTarget: isAndroidCompat ? "chrome61" : undefined,
    // publicDir الافتراضي هو "public" — تُنسخ كل محتوياته إلى dist.
    // ملاحظة: مجلد النسخ الأصلية public/avatars/_originals مستثنى عبر .gitignore ولا يجب رفعه؛
    // ومن أراد تقليل حجم dist أكثر يحذفه قبل البناء (يُحتسب ~50MB).
    copyPublicDir: true,
    minify: 'esbuild',
    cssMinify: true,
    sourcemap: false,
    chunkSizeWarningLimit: 600,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('src/data/quranText.ts')) {
            return 'quran-text';
          }
          if (id.includes('src/data/surahs.ts')) {
            return 'quran-data';
          }
          if (id.includes('node_modules/react/') || id.includes('node_modules/react-dom/') || id.includes('node_modules/react-router-dom/')) {
            return 'vendor-react';
          }
          if (id.includes('node_modules/@radix-ui/')) {
            return 'vendor-radix';
          }
          if (id.includes('node_modules/@supabase/')) {
            return 'vendor-supabase';
          }
          if (id.includes('node_modules/@tanstack/')) {
            return 'vendor-tanstack';
          }
          if (id.includes('node_modules/lucide-react/')) {
            return 'vendor-icons';
          }
          // تحليلات المنتج: حزمة مستقلة تُخزَّن مؤقتاً ولا تدخل الرسم الأول
          if (id.includes('node_modules/posthog-js/') || id.includes('node_modules/@posthog/')) {
            return 'vendor-analytics';
          }
          // محرّك التعرّف على الصوت (تسجيل التلاوة): ثقيل ويُستخدم في صفحة واحدة فقط
          if (id.includes('node_modules/onnxruntime-web/') || id.includes('node_modules/@ricky0123/')) {
            return 'vendor-vad';
          }
          if (id.includes('node_modules/@tauri-apps/')) {
            return 'vendor-tauri';
          }
        },
        // تحميل متوازٍ أسرع للهاتف
        chunkFileNames: (chunkInfo) => {
          return `js/[name]-[hash].js`;
        },
      },
    },
  },
  plugins: [
    {
      name: 'save-boxes-plugin',
      // أسماء صور صفحات المصحف عبر وحدة افتراضية (بلا نسخ الصور داخل الحزمة)
      resolveId(id: string) {
        if (id === QURAN_PAGES_ID) return RESOLVED_QURAN_PAGES_ID;
        return null;
      },
      load(id: string) {
        if (id !== RESOLVED_QURAN_PAGES_ID) return null;
        return `export default ${JSON.stringify(readQuranPageFileNames())};`;
      },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      configureServer(server: any) {
        // 1. خدمة صفحات المصحف مباشرة وحياً من مجلد "صفحة قران"
        server.middlewares.use('/pages', (req: any, res: any, next: any) => {
          try {
            const rawName = decodeURIComponent((req.url || '').replace(/^\//, '').split('?')[0]);
            const quranFolder = path.resolve(__dirname, 'صفحة قران');
            const targetPath = path.join(quranFolder, rawName);
            if (rawName && fs.existsSync(targetPath) && fs.statSync(targetPath).isFile()) {
              const ext = path.extname(rawName).toLowerCase();
              const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
              res.setHeader('Content-Type', mime);
              res.setHeader('Cache-Control', 'no-cache');
              fs.createReadStream(targetPath).pipe(res);
              return;
            }
          } catch (e) {
            // fallback to next
          }
          next();
        });

        // 2. واجهة برمجية لجلب كافة الصفحات الموجودة فعلياً في مجلد "صفحة قران"
        server.middlewares.use('/api/quran-pages', (_req: any, res: any) => {
          res.setHeader('Content-Type', 'application/json');
          try {
            const quranFolder = path.resolve(__dirname, 'صفحة قران');
            if (fs.existsSync(quranFolder)) {
              const files = fs.readdirSync(quranFolder)
                .filter((f: string) => /\.(jpe?g|png|webp)$/i.test(f))
                .sort((a: string, b: string) => {
                  const numA = parseInt(a.match(/\d+/)?.[0] || '0', 10);
                  const numB = parseInt(b.match(/\d+/)?.[0] || '0', 10);
                  return numA - numB;
                });
              res.statusCode = 200;
              res.end(JSON.stringify(files.map((f: string) => `/pages/${f}`)));
              return;
            }
            res.statusCode = 200;
            res.end('[]');
          } catch (err: any) {
            res.statusCode = 500;
            res.end(JSON.stringify({ error: err.message }));
          }
        });

        // خدمة ملفات الصوت المحلية مؤقتاً أثناء التطوير مباشرة من H:\Amine_Audio (دون اللجوء للإنترنت)
        const serveLocalDiskMp3 = (req: any, res: any, fileName: string): boolean => {
          try {
            const diskAudioDir = 'H:\\Amine_Audio';
            if (!fs.existsSync(diskAudioDir)) return false;
            const targetPath = path.join(diskAudioDir, fileName);
            if (!fs.existsSync(targetPath) || !fs.statSync(targetPath).isFile()) return false;

            const stat = fs.statSync(targetPath);
            const total = stat.size;
            res.setHeader('Content-Type', 'audio/mpeg');
            res.setHeader('Accept-Ranges', 'bytes');
            res.setHeader('Cache-Control', 'no-cache');

            if (req.method === 'HEAD') {
              res.setHeader('Content-Length', String(total));
              res.statusCode = 200;
              res.end();
              return true;
            }

            const range = req.headers?.range;
            if (range && typeof range === 'string') {
              const parts = range.replace(/bytes=/, '').split('-');
              const start = parseInt(parts[0], 10) || 0;
              const end = parts[1] ? Math.min(total - 1, parseInt(parts[1], 10)) : total - 1;
              if (start >= total || start > end) {
                res.statusCode = 416;
                res.setHeader('Content-Range', `bytes */${total}`);
                res.end();
                return true;
              }
              res.statusCode = 206;
              res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
              res.setHeader('Content-Length', String(end - start + 1));
              fs.createReadStream(targetPath, { start, end }).pipe(res);
              return true;
            }

            res.statusCode = 200;
            res.setHeader('Content-Length', String(total));
            fs.createReadStream(targetPath).pipe(res);
            return true;
          } catch {
            return false;
          }
        };

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        server.middlewares.use('/local-disk-audio', (req: any, res: any, next: any) => {
          try {
            const diskAudioDir = 'H:\\Amine_Audio';
            if (!fs.existsSync(diskAudioDir)) return next();

            const reqUrl = decodeURIComponent((req.url || '').split('?')[0]);
            if (reqUrl === '/index.json') {
              const surahNums = fs
                .readdirSync(diskAudioDir)
                .map((f: string) => {
                  const m = f.match(/^(\d+)\.mp3$/i);
                  return m ? parseInt(m[1], 10) : 0;
                })
                .filter((n: number) => n >= 1 && n <= 114);
              res.setHeader('Content-Type', 'application/json');
              res.setHeader('Cache-Control', 'no-cache');
              res.statusCode = 200;
              res.end(JSON.stringify(surahNums));
              return;
            }

            const m = reqUrl.match(/^\/(\d+\.mp3)$/i);
            if (!m) return next();
            if (serveLocalDiskMp3(req, res, m[1])) return;
            res.statusCode = 404;
            res.end('Not Found');
            return;
          } catch {
            // fallback
          }
          next();
        });

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        server.middlewares.use('/local-audio', (req: any, res: any, next: any) => {
          try {
            const diskAudioDir = 'H:\\Amine_Audio';
            if (!fs.existsSync(diskAudioDir)) return next();

            const reqUrl = decodeURIComponent((req.url || '').split('?')[0]);
            if (reqUrl === '/index.json') {
              const surahNums = fs
                .readdirSync(diskAudioDir)
                .map((f: string) => {
                  const m = f.match(/^(\d+)\.mp3$/i);
                  return m ? parseInt(m[1], 10) : 0;
                })
                .filter((n: number) => n >= 1 && n <= 114);
              res.setHeader('Content-Type', 'application/json');
              res.setHeader('Cache-Control', 'no-cache');
              res.statusCode = 200;
              res.end(JSON.stringify(surahNums));
              return;
            }

            const m = reqUrl.match(/^\/(\d+\.mp3)$/i);
            if (!m) return next();
            if (serveLocalDiskMp3(req, res, m[1])) return;
            res.statusCode = 404;
            res.end('Not Found');
            return;
          } catch {
            // fallback
          }
          next();
        });

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        server.middlewares.use('/__local_audio__', (req: any, res: any, next: any) => {
          try {
            const diskAudioDir = 'H:\\Amine_Audio';
            if (!fs.existsSync(diskAudioDir)) return next();

            const reqUrl = decodeURIComponent((req.url || '').split('?')[0]);
            if (reqUrl === '/index.json') {
              const surahNums = fs
                .readdirSync(diskAudioDir)
                .map((f: string) => {
                  const m = f.match(/^(\d+)\.mp3$/i);
                  return m ? parseInt(m[1], 10) : 0;
                })
                .filter((n: number) => n >= 1 && n <= 114);
              res.setHeader('Content-Type', 'application/json');
              res.setHeader('Cache-Control', 'no-cache');
              res.statusCode = 200;
              res.end(JSON.stringify(surahNums));
              return;
            }

            const m = reqUrl.match(/^\/(\d+\.mp3)$/i);
            if (!m) return next();
            if (serveLocalDiskMp3(req, res, m[1])) return;
            res.statusCode = 404;
            res.end('Not Found');
            return;
          } catch {
            // fallback
          }
          next();
        });

        // تغذية أدوات التقسيم (/audio/surahs/<n>.mp3 و/audio/teacher/<n>.mp3) من H:\Amine_Audio إن لم توجد في public/
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        server.middlewares.use('/audio', (req: any, res: any, next: any) => {
          try {
            const reqUrl = decodeURIComponent((req.url || '').split('?')[0]);
            const m = reqUrl.match(/^\/(?:surahs|teacher)\/(\d+\.mp3)$/i);
            if (m) {
              const publicFile = path.resolve(__dirname, 'public/audio', reqUrl.replace(/^\//, ''));
              if (!fs.existsSync(publicFile) && serveLocalDiskMp3(req, res, m[1])) return;
            }
          } catch {
            // fallback
          }
          next();
        });

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        server.middlewares.use('/api/save-boxes', (req: any, res: any) => {
          if (req.method === 'GET') {
            res.setHeader('Content-Type', 'application/json');
            try {
              if (fs.existsSync('ملف_التظليل/shading_data.json')) {
                const content = fs.readFileSync('ملف_التظليل/shading_data.json', 'utf-8');
                res.statusCode = 200;
                res.end(content || '{}');
              } else if (fs.existsSync('boxes-dump.json')) {
                const content = fs.readFileSync('boxes-dump.json', 'utf-8');
                res.statusCode = 200;
                res.end(content || '{}');
              } else if (fs.existsSync('src/data/shading/boxes-dump.json')) {
                const content = fs.readFileSync('src/data/shading/boxes-dump.json', 'utf-8');
                res.statusCode = 200;
                res.end(content || '{}');
              } else {
                res.statusCode = 200;
                res.end('{}');
              }
            } catch (err: any) {
              res.statusCode = 500;
              res.end(JSON.stringify({ error: err.message }));
            }
            return;
          }

          if (req.method === 'POST') {
            let body = '';
            req.on('data', (chunk: any) => body += chunk);
            req.on('end', () => {
              try {
                // 1. الحفظ في المجلد المخصص داخل المشروع
                if (!fs.existsSync('ملف_التظليل')) {
                  fs.mkdirSync('ملف_التظليل', { recursive: true });
                }
                fs.writeFileSync('ملف_التظليل/shading_data.json', body);

                // 2. الحفظ في ملفات المشروع المصدرية والجذر
                fs.writeFileSync('boxes-dump.json', body);
                if (fs.existsSync('src/data/shading')) {
                  fs.writeFileSync('src/data/shading/boxes-dump.json', body);
                }

                res.setHeader('Content-Type', 'application/json');
                res.statusCode = 200;
                res.end(JSON.stringify({ success: true, message: 'saved in project files' }));
              } catch (err: any) {
                res.statusCode = 500;
                res.end(JSON.stringify({ error: err.message }));
              }
            });
            return;
          }

          res.statusCode = 405;
          res.end('Method Not Allowed');
        });

        // 3. واجهة برمجية لحفظ توقيتات السور في ملفات المشروع والحاسوب
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        server.middlewares.use('/api/save-timings', (req: any, res: any) => {
          if (req.method === 'GET') {
            res.setHeader('Content-Type', 'application/json');
            try {
              if (fs.existsSync('ملف_التظليل/timings_data.json')) {
                const content = fs.readFileSync('ملف_التظليل/timings_data.json', 'utf-8');
                res.statusCode = 200;
                res.end(content || '{}');
              } else if (fs.existsSync('src/data/shading/timings-dump.json')) {
                const content = fs.readFileSync('src/data/shading/timings-dump.json', 'utf-8');
                res.statusCode = 200;
                res.end(content || '{}');
              } else {
                res.statusCode = 200;
                res.end('{}');
              }
            } catch (err: any) {
              res.statusCode = 500;
              res.end(JSON.stringify({ error: err.message }));
            }
            return;
          }

          if (req.method === 'POST') {
            let body = '';
            req.on('data', (chunk: any) => body += chunk);
            req.on('end', () => {
              try {
                if (!fs.existsSync('ملف_التظليل')) {
                  fs.mkdirSync('ملف_التظليل', { recursive: true });
                }
                fs.writeFileSync('ملف_التظليل/timings_data.json', body);
                if (fs.existsSync('src/data/shading')) {
                  fs.writeFileSync('src/data/shading/timings-dump.json', body);
                }
                res.setHeader('Content-Type', 'application/json');
                res.statusCode = 200;
                res.end(JSON.stringify({ success: true, message: 'timings saved in project files' }));
              } catch (err: any) {
                res.statusCode = 500;
                res.end(JSON.stringify({ error: err.message }));
              }
            });
            return;
          }

          res.statusCode = 405;
          res.end('Method Not Allowed');
        });

        // 4. واجهة برمجية لحفظ معلومات السور في ملفات المشروع والحاسوب
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        server.middlewares.use('/api/save-surah-info', (req: any, res: any) => {
          if (req.method === 'GET') {
            res.setHeader('Content-Type', 'application/json');
            try {
              if (fs.existsSync('ملف_التظليل/surah_info_data.json')) {
                const content = fs.readFileSync('ملف_التظليل/surah_info_data.json', 'utf-8');
                res.statusCode = 200;
                res.end(content || '{}');
              } else if (fs.existsSync('src/data/shading/surah-info-dump.json')) {
                const content = fs.readFileSync('src/data/shading/surah-info-dump.json', 'utf-8');
                res.statusCode = 200;
                res.end(content || '{}');
              } else {
                res.statusCode = 200;
                res.end('{}');
              }
            } catch (err: any) {
              res.statusCode = 500;
              res.end(JSON.stringify({ error: err.message }));
            }
            return;
          }

          if (req.method === 'POST') {
            let body = '';
            req.on('data', (chunk: any) => body += chunk);
            req.on('end', () => {
              try {
                if (!fs.existsSync('ملف_التظليل')) {
                  fs.mkdirSync('ملف_التظليل', { recursive: true });
                }
                fs.writeFileSync('ملف_التظليل/surah_info_data.json', body);
                if (fs.existsSync('src/data/shading')) {
                  fs.writeFileSync('src/data/shading/surah-info-dump.json', body);
                }
                res.setHeader('Content-Type', 'application/json');
                res.statusCode = 200;
                res.end(JSON.stringify({ success: true, message: 'surah info saved in project files' }));
              } catch (err: any) {
                res.statusCode = 500;
                res.end(JSON.stringify({ error: err.message }));
              }
            });
            return;
          }

          res.statusCode = 405;
          res.end('Method Not Allowed');
        });
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        server.middlewares.use('/api/send-email', async (req: any, res: any) => {
          if (req.method === 'POST') {
            let body = '';
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            req.on('data', (chunk: any) => body += chunk);
            req.on('end', async () => {
              try {
                const payload = JSON.parse(body);
                const resp = await fetch('https://api.resend.com/emails', {
                  method: 'POST',
                  headers: {
                    'Authorization': `Bearer ${payload.apiKey || Buffer.from('cmVfVHFBdlFBZU5fRXlld0Jja3ZaR2RxRk0xTDhiVUx3VEJx', 'base64').toString('utf-8')}`,
                    'Content-Type': 'application/json'
                  },
                  body: JSON.stringify(payload.data)
                });
                const data = await resp.json();
                res.setHeader('Content-Type', 'application/json');
                res.statusCode = resp.status;
                res.end(JSON.stringify(data));
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              } catch (err: any) {
                res.statusCode = 500;
                res.end(JSON.stringify({ error: err.message }));
              }
            });
          } else {
            res.statusCode = 405;
            res.end('Method Not Allowed');
          }
        });

        // 5. تشغيل مسارات /api المحلية (api/*.ts) أثناء التطوير مباشرة — بلا حاجة إلى Vercel
        // كل مسار يرجع JSON دائماً (نجاحاً أو خطأً)، فلا ينهار العميل بخطأ JSON فارغ.
        server.middlewares.use(async (req: any, res: any, next: any) => {
          const rawUrl = (req.url || "").split("?")[0];
          if (!rawUrl.startsWith("/api/")) return next();
          const alreadyHandled = [
            "/api/quran-pages",
            "/api/save-boxes",
            "/api/save-timings",
            "/api/save-surah-info",
            "/api/send-email",
          ];
          if (alreadyHandled.includes(rawUrl)) return next();

          const sendJson = (status: number, body: any) => {
            if (res.writableEnded) return;
            res.statusCode = status;
            res.setHeader("Content-Type", "application/json; charset=utf-8");
            res.end(JSON.stringify(body ?? {}));
          };

          const rel = rawUrl.replace(/^\/api\//, "").replace(/\/+$/, "");
          if (!rel || !/^[a-zA-Z0-9_\-/]+$/.test(rel) || rel.includes("..")) {
            return sendJson(404, { ok: false, error: "المسار غير موجود" });
          }
          const apiRoot = path.resolve(__dirname, "api");
          const apiFile = path.resolve(apiRoot, `${rel}.ts`);
          if (!apiFile.startsWith(apiRoot) || !fs.existsSync(apiFile)) {
            return sendJson(404, { ok: false, error: "المسار غير موجود" });
          }

          try {
            const query: Record<string, string> = {};
            const qs = new URL(req.url || "", "http://localhost").searchParams;
            qs.forEach((value: string, key: string) => { query[key] = value; });

            let parsedBody: any = {};
            if (req.method !== "GET" && req.method !== "HEAD") {
              let rawBody = "";
              await new Promise<void>((resolve) => {
                req.on("data", (chunk: any) => { rawBody += chunk; });
                req.on("end", () => resolve());
                req.on("error", () => resolve());
              });
              if (rawBody.trim()) {
                try {
                  parsedBody = JSON.parse(rawBody);
                } catch {
                  return sendJson(400, { ok: false, error: "صيغة الطلب غير صحيحة" });
                }
              }
            }

            const apiId = "/" + path.relative(__dirname, apiFile).replace(/\\/g, "/");
            const mod = await server.ssrLoadModule(apiId);
            const handler = mod.default;
            if (typeof handler !== "function") {
              return sendJson(500, { ok: false, error: "ملف الـ API لا يصدّر دالة معالجة" });
            }

            const shimRes: any = {
              statusCode: 200,
              status(code: number) {
                this.statusCode = code;
                return this;
              },
              setHeader(k: string, v: any) {
                res.setHeader(k, v);
                return this;
              },
                json(body: any) {
                if (res.writableEnded) return this;
                res.statusCode = this.statusCode || 200;
                res.setHeader("Content-Type", "application/json; charset=utf-8");
                res.end(JSON.stringify(body ?? {}));
                return this;
              },
                end(body?: any) {
                if (res.writableEnded) return this;
                res.statusCode = this.statusCode || 200;
                res.setHeader("Content-Type", "application/json; charset=utf-8");
                res.end(typeof body === "string" ? body : JSON.stringify(body ?? {}));
                return this;
              },
            };

            await handler(
              { method: req.method, query, body: parsedBody, headers: req.headers },
              shimRes
            );
            if (!res.writableEnded) {
              sendJson(500, { ok: false, error: "لم يرجع مسار الـ API أي استجابة JSON" });
            }
          } catch (err: any) {
            console.error("[api-dev] error:", err);
            sendJson(500, {
              ok: false,
              error: `تعذّر تشغيل مسار الـ API محلياً: ${err?.message || "خطأ غير معروف"}`,
            });
          }
        });
      }
    },
    // نسخة واحدة فقط من صور المصحف تعيش في "صفحة قران".
    // أثناء التطوير يخدمها وسيط /pages مباشرة من هناك، وعند البناء تُنسخ إلى dist/pages
    // لأن النشر الساكن (Vercel/Tauri) يحتاج الملفات داخل dist.
    {
      name: 'copy-quran-pages-to-dist',
      apply: 'build' as const,
      closeBundle() {
        try {
          const srcDir = path.resolve(__dirname, 'صفحة قران');
          const destDir = path.resolve(__dirname, 'dist/pages');
          if (!fs.existsSync(srcDir)) return;
          fs.mkdirSync(destDir, { recursive: true });
          for (const file of fs.readdirSync(srcDir)) {
            if (!/\.(jpe?g|png|webp)$/i.test(file)) continue;
            fs.copyFileSync(path.join(srcDir, file), path.join(destDir, file));
          }
        } catch (e) {
          console.debug('Quran pages copy hook:', e);
        }
      },
    },
    react(),
    mcpPlugin(),
    mode === "development" && componentTagger(),
    VitePWA({
      registerType: "autoUpdate",
      srcDir: "src",
      filename: "service-worker.js",
      strategies: "injectManifest",
      injectManifest: {
        swSrc: path.resolve(__dirname, "src/service-worker.js"),
        globPatterns: ["**/*.{js,css,html,ico,webmanifest,woff2}"],
        maximumFileSizeToCacheInBytes: 5000000,
        injectionPoint: "self.__WB_MANIFEST",
      },
      injectManifestBuildOptions: {
        minify: false,
        sourcemap: false,
        target: "esnext",
      },
      injectManifestRollupOptions: {
        rollupOptions: {
          treeshake: false,
        },
      },
      devOptions: {
        enabled: false,
      },
      includeAssets: ["favicon.ico", "my-photo.png", "background-kids.jpg", "pwa-192x192.png", "pwa-512x512.png"],
      manifest: {
        name: "حاج أيوب أمين",
        short_name: "حاج أيوب أمين",
        description: "تطبيق تعليمي لترفيه الطفل بعد قراءة القرآن",
        theme_color: "#D2B48C",
        background_color: "#F5F5DC",
        display: "standalone",
        dir: "rtl",
        lang: "ar",
        start_url: "/",
        icons: [
          {
            src: "/pwa-192x192.png",
            sizes: "192x192",
            type: "image/png",
          },
          {
            src: "/pwa-512x512.png",
            sizes: "512x512",
            type: "image/png",
          },
          {
            src: "/pwa-512x512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
        ],
      },
      workbox: {
        maximumFileSizeToCacheInBytes: 1000000,
        navigateFallbackDenylist: [/^\/~oauth/],
        globPatterns: ["**/*.{js,css,html,ico,png,jpg,jpeg,svg,woff,woff2}"],
        runtimeCaching: [
          {
            urlPattern: /^\/audio\/.*\.mp3$/,
            handler: "CacheFirst",
            options: {
              cacheName: "audio-cache",
              rangeRequests: true,
              expiration: { maxEntries: 500, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            // صوت السور السحابي (Supabase) — يُحفظ بعد أول تشغيل للعمل دون إنترنت
            urlPattern: ({ url }) => url.href.includes("/storage/v1/object/public/quran-audio/"),
            handler: "CacheFirst",
            options: {
              cacheName: "cloud-audio-cache",
              rangeRequests: true,
              expiration: { maxEntries: 500, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            // صوت السور من HuggingFace — يُحفظ بعد أول تشغيل للعمل دون إنترنت
            urlPattern: ({ url }) => url.hostname.includes("huggingface.co") && url.pathname.endsWith(".mp3"),
            handler: "CacheFirst",
            options: {
              cacheName: "hf-audio-cache",
              rangeRequests: true,
              expiration: { maxEntries: 200, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            // صور صفحات المصحف المحلية: لا تُخزَّن في الـ SW لمنع اكتساب腌-cache وتأخير التحديثات
            // (تحويل التخزين إلى تصفح مؤقت مباشر عبر الشبكة للملفات الثقيلة)
          },
          {
            // صور صفحات المصحف من سيرفر HuggingFace — تُحفظ بعد أول عرض للعمل دون إنترنت
            urlPattern: ({ url }) => url.hostname.includes("huggingface.co") && /\/pages\/.*\.(?:jpg|jpeg|png)/.test(url.pathname),
            handler: "CacheFirst",
            options: {
              cacheName: "hf-pages-cache",
              expiration: { maxEntries: 300, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
    }),
  ].filter(Boolean),
  // 🧹 إنتاج نظيف: حذف طباعة التصحيح و debugger من الحزمة نهائياً.
  // يقلّل حجم الحزمة ويُوفّر عمل المُحلّل على الهواتف أثناء الصوت/التظليل/الألعاب،
  // وتظلّ رسائل console.warn/error موجودة لأنها تُستخدم في تشخيص الأعطال الإنتاجية.
  esbuild:
    mode === "production"
      ? { pure: ["console.log", "console.debug", "console.info"], drop: ["debugger"], legalComments: "none" }
      : undefined,
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },    dedupe: ["react", "react-dom", "react/jsx-runtime", "react/jsx-dev-runtime", "@tanstack/react-query", "@tanstack/query-core"],
  },
  optimizeDeps: {
    exclude: ["@ricky0123/vad-web", "onnxruntime-web"],
  },
  });
});
