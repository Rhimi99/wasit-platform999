# WASIT — محرك الفيديو الحالي
### CURRENT VIDEO ENGINE — فحص تفصيلي

> كل ادعاء هنا له مرجع في الكود. ما هو «تعريف» قلتُ عنه تعريف، وما هو «تنفيذ» أثبتُّه.

---

## 1. خريطة المكوّنات

| المكوّن | الملف | الأسطر | الدور |
| --- | --- | --- | --- |
| منفّذ الوكيل | `modules/ai/agent-implementations.ts` | 572–947 | يقرأ المنتج، يبني الحقائق، يستدعي الإنتاج، يخزّن |
| محرك الإنتاج | `lib/media/marketing-video.ts` | 521 | سكريبت → صوت → مشاهد → مزج → MP4 |
| كتابة السكريبت | `lib/media/video-script.ts` | 370 | 5 مشاهد + CTA + الحقائق المستخدمة |
| الصوت | `lib/media/tts.ts` | 381 | Piper + كتالوج الأصوات + الثغرات |
| حزم الأصوات | `lib/media/voice-pack.ts` | 191 | تسجيلات بشرية بترخيص صريح |
| الموسيقى | `lib/media/music.ts` | 100 | توليد مذبذبات (بلا عينات) |
| المزج | `lib/media/audio-mix.ts` | 136 | WAV، ducking، loudnorm |
| بوابة الجودة | `lib/media/video-quality.ts` | 505 | 19 فحصاً |
| فحص الملف | `lib/media/verify.ts` | 103 | ffprobe + فك ترميز كامل |
| قياس المدة | `lib/media/mp4.ts` | 77 | قراءة `mvhd` من البايتات |
| المخزن | `lib/media/local-storage.ts` + `port.ts` | 95+31 | put/get/getRange/size/delete |
| المزوّد | `lib/media/video-provider.ts` | 271 | `structural` (مبسّط) و`noop` |
| رفع الصور | `modules/media/images.ts` | 408 | تحقق + اشتقاق + ملكية |
| خدمة الوسائط | `modules/media/service.ts` | 487 | مسار `/api/media/marketing-videos` |

---

## 2. مسار البيانات: من الطلب إلى MP4

### المسار (أ) — عبر الوكيل

```
POST /api/ai/agents/marketing-video-agent/tasks
   │
   ├─ createAgentTask (capabilities + requiresHumanApproval)
   │        ↓ awaiting_approval
   ├─ POST /api/ai/tasks/:id/approve
   │        ↓ running
   ├─ execMarketingVideoAgent
   │     ├─ SELECT products (name/nameAr/nameFr/description/brand/basePrice/currencyCode/status)
   │     ├─ SELECT merchants/suppliers/companies (sellerName)
   │     ├─ ownership + status === 'ACTIVE'
   │     ├─ resolveVideoProvider().isAvailable()
   │     ├─ produceMarketingVideo({ workDir, facts, language, audience, style, objective, targetSeconds })
   │     │      ├─ buildVideoScript → 5 scenes
   │     │      ├─ resolveVoice(language) → piper | voicepack | null
   │     │      ├─ synthesizeSpeech × scene → WAV
   │     │      ├─ planTimeline (مدد حسب الصوت)
   │     │      ├─ renderSceneClip × scene  ← gradients + ASS
   │     │      ├─ renderMusicBed → WAV
   │     │      ├─ mixVoiceoverTrack
   │     │      ├─ ffmpeg: xfade + amix + loudnorm → MP4
   │     │      └─ evaluateMarketingVideo → 19 فحصاً
   │     ├─ storage.put(agent-videos/<user>/<task>-<hash>.mp4)
   │     ├─ UPDATE agent_tasks.result (video metadata + readiness)
   │     └─ writeAudit + runAIFeature (usage/cost)
   │        ↓ succeeded
   └─ GET /api/ai/tasks/:id/video  أو  /api/media/marketing-videos/:id/download
```

### المسار (ب) — عبر `/api/media`

```
POST /api/media/marketing-videos  (MEDIA_UPLOAD)
   ├─ ownership + ACTIVE
   ├─ assertWithinBudget
   ├─ INSERT media_assets (status=PENDING)
   ├─ videoRenderSemaphore().run(15s) → provider.render(spec)
   │      └─ StructuralVideoProvider: لون + ASS فقط (بلا صوت/موسيقى/فحوص)
   ├─ measureMp4DurationSeconds → 35–120؟
   ├─ storage.put(videos/<assetId>.mp4)
   └─ UPDATE media_assets (READY, duration, w/h)
```

**الخلاصة:** مساران مختلفان تماماً في القدرة، يتشاركان فقط المخزن والتحقق من الملكية.

---

## 3. `RenderSpec`: الحقول المستخدمة والمهملة

| الحقل | يُستخدم؟ | ملاحظة |
| --- | --- | --- |
| `productId` | ✅ | |
| `productName` | ✅ | مترجم حسب اللغة |
| `description` | ✅ | |
| `brand` | ✅ | يظهر في النص |
| `price` / `currencyCode` | ✅ | |
| `sellerName` | ✅ | مشهد الثقة |
| **`imageUrl`** | ❌ **`null` دائماً** | **لا يُقرأ في أي مزوّد** |
| `language` | ✅ | |
| `audience` / `style` | ✅ | |
| `durationSeconds` | ✅ | |

**`imageUrl` هو نقطة الربط المصمّمة مسبقاً ولم تُستخدم.** التصميم في الملف 03 يبني عليها.

---

## 4. تفاصيل الإنتاج الفعلي

### 4.1 المشاهد الخمسة

| # | النوع | الوظيفة | المدة الدنيا |
| --- | --- | --- | --- |
| 1 | `hook` | خطّاف الانتباه | 4.5 ث |
| 2 | `value` | القيمة/الفائدة | متغير |
| 3 | `detail` | تفصيل المنتج | متغير |
| 4 | `trust` | البائع/الثقة | متغير |
| 5 | `cta` | دعوة الإجراء | 5 ث |

### 4.2 كيف يُرسم المشهد؟ (هذا هو القيد)

```ts
// marketing-video.ts:369
const source = `gradients=s=${width}x${height}:c0=${from}:c1=${to}:...:speed=0.06`;
```

- خلفية = **تدرّج لوني متحرك**.
- النص = ترجمة ASS عبر libass.
- لا صورة، لا فيديو، لا لقطة.

### 4.3 الصوت

| العنصر | التنفيذ |
| --- | --- |
| المحرك | Piper (ثنائي محلي) |
| الأصوات | ar_JO-kareem · fr_FR-upmc · en_US-lessac · zh_CN-huayan |
| الترخيص | MIT، استخدام تجاري ✅ |
| `ar-TN` | ❌ لا صوت — `VOICE_GAPS` |
| حزمة صوت | تسجيلات **سطر بسطر** (sha256 للنص) — ليست TTS عاماً |

### 4.4 الموسيقى والمزج

- الموسيقى: مذبذبات + مظروف — **لا عينات خارجية، لا حقوق**.
- المزج: `amix` ثم `loudnorm` (I = `VIDEO_LOUDNESS_TARGET_LUFS`، TP = ‎-1.5) ثم `alimiter`.
- التمرير: `xfade` بمدة `TRANSITION_SECONDS`.

### 4.5 بوابة الجودة (19 فحصاً)

| الفئة | الفحوص |
| --- | --- |
| المدة | `duration.window` · `duration.match` |
| الحاوية/الترميز | `container.playable` · `video.codec` · `video.resolution` · `video.frame_rate` · `video.black_frames` |
| الصوت | `audio.stream` · `audio.loudness` · `audio.true_peak` · `audio.voiceover` · `audio.speech_continuity` · `audio.voice_language` · `audio.dialect_native` |
| النص | `text.script_language` · `text.dialect` · `text.cta` · `text.claims` · `text.subtitles` |

**لا يوجد أي فحص للصور** — لأن لا صور في المسار.

---

## 5. الصور: البنية موجودة، والاستخدام غائب

| القدرة | موجودة؟ | المكان |
| --- | --- | --- |
| رفع صورة منتج | ✅ | `uploadProductImage` |
| تحقق magic bytes (JPEG/PNG/WebP فقط) | ✅ | `sniffImageType` |
| رفض SVG/HTML | ✅ | نفس الملف |
| حد الحجم | ✅ 5 MB | `MEDIA_MAX_IMAGE_BYTES` |
| حد العدد | ✅ 8 صور/منتج | `MEDIA_MAX_IMAGES_PER_PRODUCT` |
| حد الأبعاد | ✅ 40 MP / 20k ضلع | `MAX_IMAGE_PIXELS` |
| اشتقاق معروض 1600px | ✅ | `buildImageDerivative` |
| ترتيب + صورة أساسية | ✅ | `product_images.isPrimary/sortOrder` |
| تخزين خاص + مفتاح آمن | ✅ | `products/<id>/<asset>.<ext>` |
| **قراءة الصور داخل وكيل الفيديو** | ❌ | — |
| **تركيب الصور في المشاهد** | ❌ | — |
| **فحوص جودة للصور** | ❌ | — |

**مهم:** نطاق الوكيل (A2) يتضمن `media_assets` بالفعل:

```ts
allowedTables: ['products', 'media_assets', 'suppliers', 'merchants', 'companies']
```

أي أن **قراءة بيانات الصور مسموحة تصميمياً**؛ الناقص هو قراءة البايتات والتركيب.

---

## 6. التخزين

| البند | القيمة |
| --- | --- |
| المشغّل | `local` فقط (`MEDIA_STORAGE`) |
| الجذر | `.wasit-media` (`MEDIA_STORAGE_DIR`) |
| عزل الاختبار | `assertIsolatedMediaDir` يمنع الكتابة في مخزن الإنتاج |
| تحقق المفتاح | charset صارم + منع `..` + تأكيد البقاء داخل الجذر |
| مفاتيح الفيديو | `videos/<assetId>.mp4` · `agent-videos/<userId>/<taskId>-<hash>.mp4` |
| التنزيل | رمز موقّع بمدة `MEDIA_DOWNLOAD_TTL_SECONDS` (900) |

---

## 7. الموارد والحدود

| الحد | القيمة | المرجع |
| --- | --- | --- |
| تزامن الإنتاج | 2 | `MEDIA_VIDEO_MAX_CONCURRENCY` |
| مهلة الانتظار في الطابور | 15 ث | `MEDIA_VIDEO_QUEUE_TIMEOUT_MS` |
| مهلة ffmpeg | 180 ث لكل مشهد · 300 ث للتركيب النهائي | `marketing-video.ts:383,504` |
| مهلة مزوّد `structural` | 300 ث | `video-provider.ts` |
| أقصى حجم فيديو | 52 MB | `MEDIA_MAX_VIDEO_BYTES` |
| الأبعاد | 720×1280 | `VIDEO_WIDTH/HEIGHT` |
| الإطارات | 25 | `VIDEO_FPS` |
| المدة | 35–120 ث | `MARKETING_VIDEO_DURATION` |
| التكلفة المسجّلة | `0.000000` USD | `RENDER_ESTIMATED_COST_USD` |

**ملاحظة:** التكلفة صفر لأن الإنتاج محلي. أي مزوّد خارجي يتطلب نموذج تكلفة جديداً.

---

## 8. معالجة الأخطاء وإعادة المحاولة

| الحالة | السلوك الحالي |
| --- | --- |
| منتج غير موجود / غير مملوك / غير ACTIVE | رفض صريح قبل الإنتاج |
| مزوّد غير متاح | رفض برسالة `unavailableReason()` |
| صوت غير متوفر للغة | إنتاج صامت **ثم رفض في بوابة الجودة** (لا تسليم) |
| فشل ffmpeg | استثناء ⇒ مهمة `failed` مع السبب |
| مدة خارج النطاق | رفض بعد قياس الملف الفعلي |
| حجم زائد | رفض |
| **إعادة محاولة تلقائية** | ❌ لا يوجد في مسار الإنتاج |
| إعادة محاولة على مستوى الخطوة | ✅ عبر المشرف (`retryStep`) للخطوات الفاشلة |

**الفجوة:** لا «أعد إنتاج المشهد الثالث فقط». أي فشل = إعادة الإنتاج كاملاً.

---

## 9. الأدوات المسجّلة وغير المربوطة

| الأداة | الحالة |
| --- | --- |
| `media.read_assets` | مسجّلة (قراءة) |
| `marketing.read_catalogue` | مسجّلة |
| `video.*` (تخطيط/إنتاج/نشر) | **غير موجودة في السجل** — مذكورة في الكتالوج فقط |
| `marketing.read_brand_assets` | غير موجودة |
| `report.generate` | معلنة، **UNBOUND** |

**الأثر:** الوكيل لا يستطيع «طلب صورة» أو «نشر فيديو» كأداة. كل شيء داخل المنفّذ.

---

## 10. ما هو حقيقي وما هو تعريف

| البند | التصنيف |
| --- | --- |
| إنتاج MP4 | **تنفيذ حقيقي** (مُختبر) |
| تعليق صوتي 4 لغات | **تنفيذ حقيقي** |
| بوابة 19 فحصاً | **تنفيذ حقيقي** |
| موسيقى مولّدة | **تنفيذ حقيقي** |
| `ar-TN` | **ثغرة معلنة** (رفض صريح) |
| حزمة صوت | **تنفيذ حقيقي** لكنها مكتبة أسطر |
| صور المنتج | **غائبة تماماً** |
| `imageUrl` | **تعريف بلا تنفيذ** |
| `video.publish` | **تعريف بلا منفّذ** |
| مزوّد خارجي | **غير موجود** (`VIDEO_PROVIDER` = structural/noop فقط) |
| إعادة إنتاج مشهد واحد | **غير موجود** |
| تقدّم مرئي | **غير موجود** (الطلب متزامن) |

---

## 11. الخلاصة الهندسية

1. المحرك **حقيقي وناضج تقنياً** — لا يحتاج إعادة كتابة.
2. **الصور هي الفجوة الوحيدة الكبرى** في القيمة التجارية.
3. **المسارين المزدوجين** دين تقني يجب سداده قبل إضافة قدرات.
4. **نقطة الربط جاهزة**: `RenderSpec.imageUrl` + `media_assets` داخل النطاق.
5. كل ما يلزم للصور موجود في المنصة (رفع، تحقق، تخزين، ترتيب) — الناقص هو **التركيب**.
