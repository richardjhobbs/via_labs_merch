# Multi-format intake for apparel merchandising (voice, video, photo, handwriting, sketches, chat screenshots) into tech packs and structured sample/QC comments

Research date: 9 Dec 2026. Evidence labels used throughout:
- **[F]** = I fetched the page and read the content.
- **[S]** = taken from a search-result summary only; page not opened. Treat as a lead, verify before quoting.
- **Inference** items are in their own sub-sections.
Sources older than 2024 are marked "(pre-2024)". Many sources in this field are vendor blogs; that is flagged where it applies.

## 1. Real-world practice: how fit, sample, PP, inspection and tech pack changes are communicated, and what goes wrong

### Takeaway
Chat apps (WeChat, WhatsApp) carrying photos, video and quick text are the working channel alongside email and PDF/Excel tech packs; the consistently described failure is a change agreed in chat that never reaches the master tech pack, so the floor works from an old version. The evidence I found is practitioner and vendor blog material, not surveys: I found no quantified industry survey on lost comments or mistranslation.

### Cited Findings
- Sourcing guides describe WeChat/WhatsApp as the channel for "real-time updates, quick questions, or sharing images and videos during production", with email kept for detailed, non-urgent matters. [S] — [Uphance](https://uphance.com/blog/avoiding-miscommunication-with-manufacturers/)
- A manufacturer blog describes the core failure pattern: the brand sends the fit change over WhatsApp or WeChat while the production manager still holds a printed copy of tech pack version 1. [S; exact page among the two listed not confirmed] — [ZEKA](https://zhongqianclo.com/common-tech-pack-mistakes-manufacturing/); [Techpacker blog](https://techpacker.com/blog/tech-packs/traditional-vs-modern-tech-packs/)
- A cap-industry post states that when tech packs go out as email attachments or WeChat previews, outdated versions circulate. [S] — [New Generation HK](https://newgeneration.hk/information/blog/how-tech-packs-are-saving-cap-manufacturers-in-china-260503)
- Practitioner guidance: every fit-session comment should be entered into the tech pack, not only emailed; the sender should state which version the factory is to work from each time; fit comments should stay tied to sample version, evaluator, date and disposition; the factory should acknowledge the version it will sample. [S] — [Desinder](https://www.desinder.com/tech-pack-mistakes/); [Specter OS](https://www.specter-os.com/blog/how-to-make-a-tech-pack); [Clothing Manufacturer China checklist](https://clothingmanufacturerchina.com/resources/clothing-tech-pack-checklist)
- A factory operator's blog gives a concrete handoff failure: a wash-recipe question went unanswered for a week across sales rep, merchandiser and production planner, and the order shipped with the wrong tint. [S; single anecdote, factory marketing] — [Fumao / shanghaigarment.com](https://shanghaigarment.com/?p=77818)
- Incumbent PLM vendors position mobile capture as the fix for the same pain: Centric's Sample Review app has teams "take photos and add comments in Centric PLM in real-time during sample review sessions", and its Fit Review app records measurement notes "without having to return to their desks"; Centric claims it removes post-meeting note entry and photo upload. [S; vendor marketing] — [Centric Software sample review](https://centricsoftware.com/sample-review)
- QC inspection apps already treat voice and photo as normal capture: QIMAone's inspector app lists "Use your voice to control the app and record measurements", blurry-photo detection, location tags on photos, and collection of "photos, video, and documents". [F] — [QIMAone Inspector App](https://www.qima.com/qimaone/inspector-app)

### Inferences
- The durable problem is not capture (people already capture in chat) but reconciliation: getting a chat comment attached to the right style, sample round, version and POM, and reflected in the master spec. That maps directly onto VIA Merch's existing `records`/`samples`/`measurements` model with human confirmation.
- The fact that both Centric and QIMA ship voice/photo capture inside their own apps suggests demand is for capture at the point of work (fit room, inspection table); buying offices and factories outside those suites still do this in chat, which is the gap a chat-connected agent can fill.
- Mistranslation is widely asserted but I found no measured evidence; treat it as plausible, unquantified.

### Gaps
- No industry survey (Sourcing Journal, Just Style, The Interline, WhichPLM, Apparel Resources, Textile Today) found quantifying lost comments, version confusion, re-sampling rounds caused by miscommunication, or share of comments sent by voice note. Targeted searches returned only vendor/factory blogs.
- No evidence found on how common voice notes specifically are versus photos with text in Bangladesh, Vietnam or India factory communication. Needs customer interviews.
- No sources found on handwritten measurement sheet prevalence or fit-session video practice; practitioner forums (Reddit, LinkedIn) did not surface usable posts in search.
- PP meeting note practice and inline/final inspection reporting formats: nothing citable found beyond QC vendor pages.

## 2. Handwriting, forms, annotated photos and sketches: what vision models can do, and verification patterns

### Takeaway
Handwriting is the weakest link in document AI as of late 2026: the best model on a dedicated 2026 benchmark scores about 72% versus 77% for humans, and most model errors come from guessing what "should" be written rather than reading it. That failure mode is exactly wrong for measurement charts (digits carry no language context), so tolerance checks against the spec and per-field human review are necessary, not optional.

### Cited Findings
- WildHandBench (arXiv, Aug 2026): 500 handwritten documents (free text, tables, formulas), four languages, nine real-world scenarios, 18 models. Best model 71.85% overall; humans 77.09%; for contrast the top model on printed-document parsing (OmniDocBench) reaches 96.34%. 63-91% of model errors are "prior-driven" (reliance on language priors rather than the visual content) versus 49% for humans. [F, abstract only; model names not in abstract] — [WildHandBench](https://arxiv.org/abs/2608.22959)
- A field test of "major cloud OCR APIs" on 225 real handwritten form pages reported roughly 65% field-level accuracy. [F via LlamaIndex, which gives no link, methodology or tool names for the test; weak] — [LlamaIndex](https://www.llamaindex.ai/insights/best-ocr-for-handwritten-forms)
- LlamaIndex's own ExtractBench (370 documents, 169 forms; vendor benchmark, published 29 Nov 2026): LlamaParse Agentic Plus 95.6% value F1 at 8.1 cents/page; an agentic loop on GPT-5.5 93.6% F1 at 27.8 cents/page; cheaper tiers 86.8-89.5% F1 at 1-3.1 cents/page. [F; vendor's own benchmark] — [LlamaIndex](https://www.llamaindex.ai/insights/best-ocr-for-handwritten-forms)
- AIMultiple cursive benchmark (100 samples from 10 writers; updated mid-2026): Gemini 3 Pro reported at 100%; DeepSeek-OCR reported last at 79%; olmOCR in the top three. Small sample, English cursive. [S for Gemini figure; F via LlamaIndex for DeepSeek-OCR and olmOCR] — [AIMultiple](https://aimultiple.com/handwriting-recognition); [LlamaIndex](https://www.llamaindex.ai/insights/best-ocr-for-handwritten-forms)
- Documented form failure modes: values placed in the wrong field when handwriting overlaps a label or drifts between fields; overwritten corrections; missed or half-ticked checkboxes; tables with spanning cells; dropped or invented text. [F] — [LlamaIndex](https://www.llamaindex.ai/insights/best-ocr-for-handwritten-forms)
- Recommended verification practice: test on 50-100 of your own real forms weighted to the worst handwriting; score per field (exact match for IDs and amounts); set confidence thresholds per field type; show the reviewer the page region next to the extracted value. [F] — [LlamaIndex](https://www.llamaindex.ai/insights/best-ocr-for-handwritten-forms)
- Open-source OCR on 5,578 handwritten prescriptions: best character error rate 0.328 (GLM-OCR), best word error rate 0.789 (PP-OCRv5); frontier LLMs not tested. Shows how bad hard handwriting remains. [S] — [dev.to](https://dev.to/kaniel_outis/how-well-can-ocr-read-doctor-handwriting-in-2026-54hn)
- Other 2025-2026 handwriting benchmarks exist but results were not retrieved: OmniHandwritingOCR, FormLens/Form6000 (6,000 handwritten forms, IIIT Hyderabad). [S] — [OmniHandwritingOCR](https://arxiv.org/pdf/2608.18586); [FormLens](https://cvit.iiit.ac.in/images/ConferencePapers/2025/FormLens.pdf)

### Inferences
- A handwritten measurement sheet is the best-suited handwriting case for VIA Merch because every value can be checked by code: the POM list and expected values come from the confirmed tech pack (`against_record_id`), so a read of "42" where spec is 24 +/- 1 is flaggable as either a real fail or a misread (digit transposition, cm/inch confusion, 1/7 and 4/9 confusion). The "prior-driven error" finding cuts both ways: never give the model the spec values while it reads, or it will read what the spec says; read blind, then compare in code.
- Practical verification stack (inference from the cited patterns plus existing product rules): (1) blind double read by two different models or two passes, disagreement flags the cell; (2) plausibility check against spec and tolerance and against the same POM's graded neighbours; (3) unit and fraction normalisation (1/8 inch fractions are common in US specs); (4) cell crop shown beside each value on the confirmation screen; (5) nothing final without a person, which the product already enforces.
- Annotated garment photos and flats with callouts: no benchmark found. Reading the callout text is ordinary OCR/handwriting; associating an arrow or circle with a garment zone or POM is spatial reasoning that current models do plausibly but unmeasured. Treat as "draft comment with the image attached", not as extraction.
- Mixed-language notes (Chinese, Vietnamese, Bengali, Hindi, Japanese): WildHandBench covers only four languages (not named in the abstract). Expect Bengali and Hindi handwriting to be materially worse than Chinese or Japanese; no direct evidence either way.

### Gaps
- No head-to-head of Claude, GPT, Gemini, Qwen-VL and DeepSeek vision on handwritten numeric tables or measurement charts. No garment-specific benchmark exists that I could find. VIA Merch would need its own eval set (50-100 real sheets per language).
- No published accuracy for Bengali, Vietnamese or Hindi handwriting from frontier models found.
- No evidence found on chat-screenshot parsing accuracy (WeChat/WhatsApp/Zalo screenshots). These are printed text and should be far easier than handwriting (printed-document parsing ~96% per the OmniDocBench figure above), but sender/time/quote-reply structure extraction is untested here; the /fix page already does this and is the best internal source of evidence.

## 3. Audio: speech-to-text for target languages, code-switching, diarisation, custom vocabulary

### Takeaway
Mandarin and Cantonese are well served (especially by Chinese providers), Vietnamese is serviceable, and Bengali and Hindi in real conditions remain poor on general models, with large spread between providers; code-switched English terms are where errors concentrate. Custom vocabulary exists on both Deepgram (keyterm prompting) and Alibaba (free hot-word lists), which matters more for garment jargon than the base model choice.

### Cited Findings
- ServiceNow code-switching benchmark (9 Jun 2026; Spanish, French, Canadian French, German with embedded English; synthetic TTS audio): ElevenLabs Scribe V2 and AssemblyAI Universal 3-Pro lead; Gemini 3 Flash close; Deepgram Nova-3 Multilingual, Voxtral and Parakeet mid; Whisper Large V3 Turbo last with WER 0.16-0.61 and a tendency to translate code-switched audio into English instead of transcribing it unless a language is set. Errors cluster in the embedded English portions. Authors advise benchmarking your own language pairs. None of VIA Merch's Asian languages were tested. [F] — [ServiceNow-AI on Hugging Face](https://huggingface.co/blog/ServiceNow-AI/code-switching)
- Mandarin-English code-switching (CS-Dialogue, 2025): SenseVoice-Small 6.71 error rate, Paraformer 9.65, Qwen2-Audio 9.76, Whisper Large-V2 15.29. [S] — [CS-Dialogue](https://arxiv.org/pdf/2502.18913)
- Dolphin paper (2025): on FLEURS, Whisper Bengali WER ranges from about 118% (smallest) to about 77% (largest model) versus Dolphin about 17.6%; Dolphin Cantonese about 6.7%. Shows Whisper-family is not usable for Bengali out of the box. [S] — [Dolphin](https://arxiv.org/pdf/2503.20212)
- LoASR-Bench (Mar 2026): Whisper-Large around 0.33-0.35 WER on Cantonese and Bengali and 0.81 on Hindi in its test conditions; Qwen3-Omni lowest on most. Column labels were unclear in the extract; treat numbers with caution. [S] — [LoASR-Bench](https://arxiv.org/html/2603.20042v1)
- Vaani Hindi benchmark (Jun 2026): includes English code-switched words; background speech is especially damaging; Google Chirp 3 best, Whisper-large-v3 substantially worse. [S] — [Vaani Benchmark](https://arxiv.org/pdf/2606.21408)
- Deepgram Nova-3: Vietnamese added Nov 2025; Cantonese (zh-HK) with a claimed 24.82% relative WER reduction in batch (May 2026); Bengali supported with claimed accuracy improvements (May 2026); keyterm prompting across languages and multilingual keyterm prompting up to 500 tokens (Dec 2025). Vendor claims. [S] — [Deepgram, 11 languages](https://deepgram.com/blog/deepgram-expands-nova-3-with-11-new-languages-across-europe-and-asia); [Deepgram, multilingual keyterm prompting](https://deepgram.com/blog/deepgram-expands-nova-3-with-10-new-languages-and-multilingual-keyterm-prompting); [Deepgram, Asia Pacific](https://deepgram.com/blog/deepgram-nova-3-expands-speech-to-text-support-across-asia-pacific)
- Alibaba Model Studio: paraformer-v2 supports Mandarin and Chinese dialects including Cantonese, Wu and Minnan; `language_hints` improves accuracy; custom hot words are free, up to 10 lists per account and 500 words per list (extendable) on Paraformer and Fun-ASR. [S] — [Aliyun recording recognition](https://help.aliyun.com/zh/model-studio/recording-file-recognition); [Aliyun custom hot words](https://help.aliyun.com/zh/model-studio/custom-hot-words/)

### Inferences
- A two-step pipeline (ASR with a garment keyterm list per tenant, then an LLM pass that repairs jargon against the style's own POM names, BOM and colour names) is likely to beat any single ASR choice, because the vocabulary that matters (POM names, trims, defect names, colour and style codes) is known per style. This is an inference; no garment-jargon ASR benchmark exists.
- Always pass a language hint: the ServiceNow result on Whisper silently translating is a real risk for a ledger-backed record; the transcript must be verbatim in the spoken language with translation as a separate, labelled step.
- Short voice notes (10-60 s WeChat/WhatsApp) with factory background noise are the realistic input; the Vaani finding on background speech suggests accuracy will be worse than benchmark figures. Keep the audio attached to the record and playable at the confirmation step.
- For the `hk_cn` profile, Paraformer/SenseVoice/Qwen audio models are the natural path and are also the strongest for Mandarin and Cantonese; for Bengali and Hindi a non-Chinese provider (Google Chirp, Deepgram, ElevenLabs, AssemblyAI) probably needs evaluation.

### Gaps
- No benchmark found for Cantonese-English, Vietnamese-English, Bengali-English or Hindi-English code-switching on commercial APIs with garment vocabulary. Turkish: nothing found.
- Diarisation quality for fit sessions and meetings (overlapping speech, 3-6 speakers, mixed languages): no evidence gathered. iFlytek, Azure and Google specifics not retrieved.
- Deepgram's Hindi and Mandarin status on Nova-3 not confirmed in this pass; pricing per minute for any provider not retrieved.
- VIA Merch's own voice input provider and its language coverage were not checked in this research.

## 4. Video: fit sessions, line walks, wash and defect video

### Takeaway
Native video input is technically cheap and easy on Gemini (about 100 tokens per second at default resolution, up to 3 hours in a 1M context), but default sampling is 1 frame per second, which misses fine detail, and I found no evidence that anyone in apparel uses AI video review in production. The defensible use is transcript plus a few key frames, not "watch the fit session".

### Cited Findings
- Gemini API video: default 1 frame per second (custom fps up to 24); about 100 tokens per second of video at default/low media resolution or about 300 at high; 66 tokens per frame at low resolution, 258 otherwise; audio 32 tokens per second; 1M-context models handle up to 3 hours at low resolution or 1 hour at high; File API up to 20 GB paid / 2 GB free; up to 10 videos per request on Gemini 2.5 and later. The docs conflict on inline size (under 100 MB in one table, under 20 MB total request in another). [F] — [Google AI video understanding docs](https://aistudio.google.com/docs/video-understanding)
- Alibaba's visual-understanding models (Qwen-VL family) accept image and video input per official docs; limits (duration, frames, size) not retrieved. [S] — [Aliyun Qwen-VL API](https://help.aliyun.com/zh/dashscope/developer-reference/tongyi-qianwen-vl-api)
- QIMAone's inspection app collects video as evidence alongside photos and documents; nothing indicates it is analysed by AI. [F] — [QIMAone Inspector App](https://www.qima.com/qimaone/inspector-app)

### Inferences
- Cost arithmetic from the Gemini figures: a 20-minute fit-session video at default resolution is roughly 1,200 s x (100 + 32) = about 160k tokens; cheap per run, but 1 fps at low resolution will not resolve seam puckering, shade or a 1 cm balance issue. High resolution triples video tokens.
- Feasible and useful: (a) audio track transcribed and diarised, with frames pulled at the timestamps where a comment is spoken, so each comment has a still attached; (b) a short defect or wash-test clip (under 60 s) summarised with key frames. Not credible yet: automated fit judgement from video, or defect counting from a line-walk video.
- Privacy: fit-model video is footage of an identifiable person, often in close-fitting garments. Inference (no source gathered): it needs explicit consent, restricted access, short retention, and should not be sent to a model provider without that being disclosed on `/privacy` and `/trust`; partners must never see it by default. Under GDPR it is personal data; body measurements derived from it add sensitivity. This needs a proper legal check; I gathered no legal source.
- Anthropic's API has no native video input as far as I know (training knowledge, not verified in this pass), so video on the main profile means frame sampling plus transcript regardless; Gemini would be a new provider to name on `/trust`.

### Gaps
- No evidence found of any apparel product analysing fit-session or line-walk video with AI, nor any user demand evidence for it.
- Qwen video limits and pricing; Gemini per-token pricing; availability of Gemini API in Hong Kong: not retrieved.
- No legal source gathered on fit-model footage (consent, biometric classification, retention norms).

## 5. Image understanding for garments: measurement from photos, defect detection, colour, sketch-to-tech-pack

### Takeaway
Measuring from a casual phone photo is not accurate enough for garment tolerances (research errors of roughly 0.75-2.6 cm against typical tolerances of 0.5-1.5 cm), defect detection accuracy claims are almost all unverified vendor numbers from fixed-camera systems, and colour from a photo is physically unreliable; all three should be treated as "attach and describe" inputs, not measurements. Sketch-to-draft-tech-pack is the one area with a crowd of new products, all producing first drafts that need review.

### Cited Findings
- Research on vision-based measurement: errors as low as 0.75-1.27 cm reported across garment types in one review; another study found about +/-1 cm average difference against tape; another reported a median difference below 2.6 cm and called it insufficient for commercial use. Several of these concern body rather than flat-garment measurement. [S; underlying papers not individually opened, candidates listed] — [GarmentIQ](https://core.ac.uk/outputs/662926578); [arXiv 2601.01639](https://arxiv.org/pdf/2601.01639v1); [3DBody.tech 2022 (pre-2024)](https://proc.3dbody.tech/papers/2022/2211montazerian.pdf)
- The Tailored app ("Measure apparel fast") requires the phone directly over the garment and parallel to the surface, gives no accuracy figure, and holds 2.7/5 from 7 ratings on the App Store. [S] — [Tailored on App Store](https://apps.apple.com/us/app/-/id6673894318)
- Fixed camera stations that read every POM on a flat garment and compare to tech pack tolerance are marketed by iFactory; no accuracy numbers given; the vendor itself notes false failures when knits are measured with a woven tolerance profile. [S; vendor marketing] — [iFactory garment measurement](https://ifactoryapp.com/industries/textile-manufacturing/garment-measurement-ai-vision-tolerance-check)
- Defect detection claims: iFactory cites 99.3% fabric detection accuracy with 0.3-1.2% false positives, and 95-98% for garments; no independent test cited. A 2026 CityU Hong Kong study describes a validated AI visual inspection system for sewing lines (figures not retrieved). [S; vendor claims unverified] — [iFactory fabric](https://ifactoryapp.com/industries/textile-manufacturing/ai-vision-fabric-defect-detection-warp-weft); [iFactory garment](https://ifactoryapp.com/industries/textile-manufacturing/ai-garment-defect-detection-sewing-assembly); [CityU](https://scholars.cityu.edu.hk/en/publications/816cad18-3fc1-4583-a8e6-4d1476893634)
- Colour: a smartphone camera does not measure a spectrum, and ambient lighting significantly changes colour values; a UCL study found chromaticity of the same target shifts with photo angle. [S] — [Springer 2025](https://link.springer.com/article/10.1007/s00216-025-06021-9); [UCL CIC 2025](https://discovery.ucl.ac.uk/id/eprint/10221769/1/CIC_2025_32_Yifan--Zhang.pdf); [Smartphone-enabled colorimetry, PMC (2023, pre-2024)](https://pmc.ncbi.nlm.nih.gov/articles/PMC10304433)
- Industry digital colour approval runs on instrument data: suppliers measure lab dips on a benchtop spectrophotometer, check in QC software and submit for digital approval; X-Rite claims approvals accelerate by 75% (vendor claim); the photo is part of the audit trail, not the measurement. [S] — [X-Rite digital colour for textiles](https://www.xrite.com/blog/digital-color-textiles); [X-Rite colour approvals](https://www.xrite.com/learning-color-education/using-our-solutions/accelerate-apparel-color-approvals)
- Sketch/photo to tech pack: "AI Tech Packs" generates a draft tech pack from a garment photo, sketch or flat with PDF/Excel export; Genpire (Product Hunt, May 2026) turns a prompt or rough sketch into a specification with sizes, grading and flats. [S] — [AI Tech Packs on Capterra](https://www.capterra.com/p/10049304/AI-Tech-Packs/); [Genpire](https://www.stork.ai/en/genpire)

### Inferences
- The right product stance on photo measurement: accept a photo of a garment with a tape or ruler visibly on the POM and read the tape (an OCR task with a checkable answer), rather than estimating dimensions from pixels. I found no source testing tape-reading accuracy; needs an internal test.
- Photo defect handling should be classification assistance for a person (suggest defect type, zone and severity from the customer's defect list, with the photo), never an automated pass/fail. No evidence supports general-purpose vision LLMs for reliable defect detection on phone photos.
- Colour: accept QTX/CxF or delta-E reports as data files and parse the numbers; on photos, the agent should explicitly decline to judge shade and say why. This is consistent with existing rule "approvals are a person's action".

### Gaps
- QTX and CxF file format specifics and Datacolor workflow: not retrieved. Parsing feasibility unverified.
- Sizer, Measmerize: not researched (both are consumer body-sizing tools as far as I know, not garment QC; unverified).
- Smartex, WiseEye, Uster fabric inspection adoption and independent accuracy: searches returned nothing usable.
- No independent evaluation of sketch-to-tech-pack output quality (correctness of POMs, grading, BOM).

## 6. Existing products: inputs, outputs, pricing, reception

### Takeaway
Two clusters exist: incumbent PLM/QC suites adding AI agents and mobile capture inside their own walled apps (Centric, Bamboo Rose, QIMA, Inspectorio), and a wave of 2024-2026 small "AI tech pack generator" tools aimed at founders and small brands working from sketches or photos. I found none that accepts voice notes, chat screenshots, handwritten sheets or video and files structured sample comments, and none positioned for buying offices or factories working across chat apps.

### Cited Findings
- **Centric Software (Dassault)**: Centric AI announced 10 Sep 2026 (NRF Europe, Paris, 15-17 Sep): AI Companion (natural language in existing tools), Centric AI MCP (connects external AI systems with permissions), Centric AI Studio (generative design), and agents including a BOM & Tech Pack Agent that turns "a rough sketch or supplier document" into a multi-line BOM by matching the closest existing style, "in minutes". Customer-reported claims: 90-98% of manual-work time reclaimed, 2-5% gross margin, up to 5% sell-through. No customers named, no GA date or pricing. [F; press release] — [Dassault/Centric press release](https://www.3ds.com/newsroom/press-releases/centric-software-unveils-centric-ai-power-smarter-product-decisions-nrf-2026)
- **Centric mobile apps**: Sample Review (photos and comments into PLM during the session) and Fit Review (measurement notes on the spot). [S; vendor page] — [Centric sample review](https://centricsoftware.com/sample-review)
- **Bamboo Rose (owner of Backbone PLM)**: "Decision Intelligence" AI capabilities listed in June 2025 include automatic generation of product tech packs, HTS classification and compliance checks. [S; press item] — [CIMdata](https://www.cimdata.com/en/industry-summary-articles/item/27779-verteego-joins-bamboo-rose-as-decision-intelligence-fueling-ai-across-totalplm)
- **PTC FlexPLM**: samples carry fit information generated from measurement sets (size, placement, tolerance, how-to-measure); POMs can be added during a sample evaluation and are highlighted; request-level and per-sample comments are separate fields; a POM can carry a how-to-measure image. No AI capture features found. [S; official help] — [FlexPLM POM updates](https://support.ptc.com/help/windchill/Windchill-FHC/en/FlexPLM_Help_Center/SamplesPOMMeasureUpdates.html); [FlexPLM sample comments](https://support.ptc.com/help/windchill/Windchill-FHC/en/FlexPLM_Help_Center/SamplesListComments.html)
- **Techpacker**: official pricing page shows a yearly plan at $420 (discounted from $840) with a 7-day trial; third-party trackers show $35/user/month and $49 starting; features are modular cards, image editing, collaboration, version tracking, PDF export. No evidence of AI sketch-to-tech-pack or voice input found. Review volume is thin (about 9-10 ratings, 3.9-4.0/5 on aggregator sites; no G2 page surfaced). [S; sources conflict on price] — [Techpacker pricing](https://techpacker.com/pricing); [xpay tracker](https://www.xpay.sh/saas-pricing/techpacker/); [Capterra UK](https://www.capterra.co.uk/software/165057/techpcker); [SaaSworthy](https://www.saasworthy.com/product/techpacker)
- **Onbrand PLM**: AI Design generates designs "from text, sketches, or photos", outputs flats, renders and tech packs built in its PLM; self-reported "10x faster design turnaround" and 30-50% fewer physical samples; demo-gated pricing. Its own roundup of five "AI tech pack generator" tools concedes that NewArc "does not generate full tech packs", and that Fashable, Refabric and Raspberry are visual concept tools where the tech pack is built elsewhere. None of the five accepts voice. [F; competitor-authored blog, May 2026] — [Onbrand blog](https://www.onbrandplm.com/blog/ai-tech-pack-generator)
- **AI Tech Packs** (YC-listed): draft tech pack from garment photo, sketch or flat; "Flat Sketch" plan $75 per seat per month or $720 per seat per year. **Genpire**: free tier plus from $29.90/month. [S] — [AI Tech Packs on Capterra](https://www.capterra.com/p/10049304/AI-Tech-Packs/); [YC listing](https://www.ycombinator.com/companies/ai-tech-packs); [Genpire](https://www.stork.ai/en/genpire)
- **QIMAone**: inspector app with voice-controlled measurement recording, blurry-photo detection, location-tagged photos, photo/video/document capture, automated reports; the page says the app "detects defects" but describes no AI defect recognition. [F] — [QIMAone Inspector App](https://www.qima.com/qimaone/inspector-app)
- **Inspectorio**: its AI platform is called Paramo (cross-network risk prediction, benchmarking, recommendations; Business Wire, Jul 2026); Apax Digital Funds made a growth investment to accelerate AI and data platform. Its QRM app calculates sample sizes, AQLs and measurement tolerances. No evidence found of voice or photo AI capture. [S] — [Business Wire](https://www.businesswire.com/news/home/20260716432965/en/); [Apax](https://www.apax.com/news-views/apax-digital-funds-invest-in-inspectorio/); [Inspectorio QRM app](https://apps.apple.com/ao/app/inspectorio-qrm-pre/id6739283771)
- **Pivot88**: acquired by TradeBeyond in September 2023, not by Inspectorio (corrects the brief's assumption). (pre-2024) [S] — [PR Newswire](https://www.prnewswire.com/news-releases/tradebeyond-acquires-pivot88-301925459.html)
- **Style3D (Lingdi)**: AI + 3D design platform with a claimed 3,000+ customers; AI sketch to editable 3D garment in about 5 minutes (vendor claim); Studio V10.0 covers construction, pattern, digital fitting, costing and production preparation. No evidence found of tech pack (工艺单) generation, voice input or DingTalk integration. [S] — [ifeng / Economic Observer interview](https://finance.ifeng.com/c/8wShgBdKpMm); [Style3D Studio V10.0](https://www.style3d.com/blog/?p=18073)
- **Streamoid** markets tech pack generation. [S; not examined] — [Streamoid](https://streamoid.com/solutions/tech-pack-generation)

### Inferences
- The AI tech pack generators target creation from nothing (founder with a sketch). VIA Merch's customers mostly receive tech packs and comments from others; the valuable direction is intake and reconciliation (read what arrives in any format, diff against the confirmed version, file against the style and round), where no product found competes directly.
- Centric shipping an MCP layer means enterprise PLM is becoming addressable by outside agents; for VIA Merch that is a future connector route alongside Delogue.
- The incumbents' numbers (90-98% time reclaimed) are marketing; no independent validation found.

### Gaps
- Not researched or nothing found: Delogue AI features, WFX, Zedonk, Trimco, Stylumia, Kit, CLO and Browzwear AI features, Raspberry AI and NewArc pricing, "Tetra", fabric-scan tools, Zhiyi (知衣), DingTalk/Feishu-based apparel tools. Chinese-language search returned nothing on voice or tech pack generation in these tools; this is a real blind spot and needs Chinese-market research (Baidu, WeChat articles) that the US-only search here cannot do.
- No G2/Capterra review text retrieved for any product; reception claims above rest on rating counts only.
- Inspectorio and TradeBeyond/Pivot88 current capture features (photo AI, voice) unverified.

## 7. Structured comment models and standards

### Takeaway
The established structures are simple and worth adopting as-is: measurements by POM against spec and tolerance per size; defects by class (critical, major, minor) counted per defective unit under ISO 2859-1 sampling; fabric by the 4-point system (ASTM D5430). Free-text fit comments in PLM are still mostly unstructured fields attached to a sample, which is the opening for comments structured by POM, component and zone.

### Cited Findings
- AQL practice: critical defects (safety/compliance) typically AQL 0; major (likely to cause a return) commonly 2.5; minor (cosmetic) commonly 4.0; sampling follows ISO 2859-1. [S] — [QIMA AQL](https://www.qima.com/aql); [Eurofins](https://www.eurofins.com/assurance/consumer-products/resources/articles/explaining-acceptance-quality-limit-aql/); [Global Sources](https://www.globalsources.com/knowledge/how-to-classify-defects-for-garment-inspection/)
- Counting is by defective garment, not individual defects, and many inspectors file each defective piece under its most serious defect class; the method should be confirmed with the customer. [S] — [ApparelSearch](https://www.apparelsearch.com/quality/aql/2.5_aql_clothing_inspection_apparel.htm)
- 4-point system (ASTM D5430, Standard Test Methods for Visually Inspecting and Grading Fabrics): commonly cited scale is up to 3 inches = 1 point, over 3 to 6 = 2, over 6 to 9 = 3, over 9 = 4, maximum 4 points per defect; the standard has several point-assignment options whose results can differ, so buyer and supplier must agree the option. Latest edition confirmed in search is D5430-13 (reapproved 2017); the ASTM store lists a "d5430-26" page, which suggests a 2026 revision that I did not verify. [S; scale from secondary source] — [V-Trust](https://chs.v-trust.com/en/blog/understanding-the-4-point-system-for-fabric-inspections); [ASTM store](https://store.astm.org/standards/d5430)
- FlexPLM's model: measurement sets per product and size provide placement, tolerance and how-to-measure (with image) per POM; sample fit information is generated from them; new POMs can be added during evaluation; comments exist at request level and at individual sample level as separate fields. [S; official help] — [FlexPLM POM updates](https://support.ptc.com/help/windchill/Windchill-FHC/en/FlexPLM_Help_Center/SamplesPOMMeasureUpdates.html); [FlexPLM measurements](https://support.ptc.com/help/windchill/Windchill-FHC/en/FlexPLM_Help_Center/MeasurementsAddlFunctionality.html)
- Inspectorio's QRM calculates sample sizes, AQLs and measurement tolerances automatically inside the inspection. [S] — [Inspectorio QRM app](https://apps.apple.com/ao/app/inspectorio-qrm-pre/id6739283771)

### Inferences
- A comment schema that fits both the incumbents' practice and multi-format intake: `{sample round, size, source artefact + locator (page, timestamp, image region), type: measurement | construction | fabric | trim | colour | wash | labelling/packing | general, POM or component, garment zone, finding, requested action, severity (critical/major/minor where it is a defect), disposition (open, accepted, rejected, carried to next round), who said it, original language + translation}`. Measurements remain numeric rows in `merch.measurements`; everything else is a comment row linked to the artefact. This is my synthesis; no source prescribes it.
- Zone classification (A/B zones by visibility, used to decide major versus minor) is buyer-specific in practice; store the customer's own defect list and zone map per party rather than hard-coding one.
- Because defect classification conventions vary by customer (count by worst class or not), the agent should propose a class and the person confirm, consistent with existing rules.

### Gaps
- ASTM D6193 (stitches and seams), ISO 4915/4916, ISO 18890 and ASTM D6240-series POM definitions: nothing retrieved; standards text is paywalled. The "40 points per 100 square yards" acceptance threshold is common trade lore but I found no source in this pass.
- No public documentation of how Centric, Backbone, Delogue or Inspectorio structure fit comments or defect code lists. Garment zone classification standard: no authoritative source found.
- ISO 2859-1 tables themselves not consulted (secondary sources only).

## 8. Demand evidence: adoption and willingness to pay versus novelty

### Takeaway
Evidence of real demand exists for mobile photo-and-comment capture in sample review and for voice entry of measurements in inspections (both shipped by large incumbents) and for document/sketch-to-BOM drafting (Centric's headline agent); evidence for AI on video, photo-based measurement and photo colour judgement is absent or negative. Almost all demand evidence is vendor-side; I found no independent survey of willingness to pay.

### Cited Findings
- Shipped by large incumbents (a proxy for demand): voice-recorded measurements and blur-checked defect photos in QIMAone [F]; photo plus comment capture during sample review in Centric [S]; sketch or supplier document to BOM in Centric AI (Sep 2026) [F]. — [QIMAone](https://www.qima.com/qimaone/inspector-app); [Centric sample review](https://centricsoftware.com/sample-review); [Centric AI press release](https://www.3ds.com/newsroom/press-releases/centric-software-unveils-centric-ai-power-smarter-product-decisions-nrf-2026)
- Investment signal: Apax Digital growth investment in Inspectorio aimed at its AI and data platform (2026). [S] — [Apax](https://www.apax.com/news-views/apax-digital-funds-invest-in-inspectorio/)
- Small-tool price points for AI tech pack drafting: $29.90/month (Genpire) to $75 per seat per month (AI Tech Packs); Techpacker around $35-49 per user per month. Indicates low willingness to pay at the small-brand end. [S] — [Genpire](https://www.stork.ai/en/genpire); [AI Tech Packs](https://www.capterra.com/p/10049304/AI-Tech-Packs/); [xpay tracker](https://www.xpay.sh/saas-pricing/techpacker/)
- Weak reception signal for photo measurement: Tailored app at 2.7/5 from 7 ratings; one study calls a 2.6 cm median error insufficient for commercial use. [S] — [Tailored](https://apps.apple.com/us/app/-/id6673894318); [GarmentIQ and related](https://core.ac.uk/outputs/662926578)
- Even a vendor roundup admits most "AI tech pack" tools produce visuals, not structured product data. [F] — [Onbrand blog](https://www.onbrandplm.com/blog/ai-tech-pack-generator)
- Handwriting remains below human accuracy on a dedicated benchmark, so any handwriting feature carries a review cost. [F] — [WildHandBench](https://arxiv.org/abs/2608.22959)

### Inferences
Ranking by strength of evidence and fit (my judgement):
1. **Strong case**: chat photos and screenshots with captions filed as structured comments on the right style, round and POM; voice notes transcribed in the original language, translated, and turned into draft comments; messy tech pack and comment documents (PDF mark-ups, Excel) diffed against the confirmed version. Pain is consistently described, inputs already arrive through connectors VIA Merch has, models are reliable on printed text and clear speech, and every output is a draft for confirmation.
2. **Worth building with guardrails**: handwritten measurement sheets (blind read, code check against spec and tolerance, cell crops at confirmation); annotated photos and marked-up flats as draft comments with the image attached; photo of tape on POM.
3. **Low priority / unproven**: fit-session video beyond transcript plus key frames; line-walk video; defect detection from phone photos.
4. **Avoid or decline explicitly**: shade/colour judgement from photos (accept spectro data instead); measurement from unscaled photos; anything that would look like an automated approval.
- The differentiator is not model capability (commodity) but the checking: each extraction compared in code against the confirmed spec, each comment tied to a version, and a person confirming. That is hard for chat-first competitors and is already VIA Merch's architecture.

### Gaps
- No independent survey or analyst data on willingness to pay for any of these capabilities; no churn or usage data for AI tech pack generators; no G2/Capterra review text gathered.
- No direct user-demand evidence for voice-note transcription in apparel sourcing specifically. Best next step is customer discovery with current tenants (count voice notes, photos, handwritten sheets per week per merchandiser).

## 9. Provider availability for Hong Kong and mainland China

### Takeaway
Anthropic does not support Hong Kong, Macau or mainland China, confirmed from its own policy and a 2026 statement; OpenAI's position was not confirmed in this pass. Multi-format intake for `hk_cn` tenants must therefore run on Qwen/Alibaba (vision, video, Paraformer ASR) and DeepSeek, which happen to be strongest for Mandarin and Cantonese speech.

### Cited Findings
- Anthropic's supported-regions policy: services are available only in listed countries and regions; any not listed is unsupported, including entities majority-owned from unsupported regions. A third-party summary (Apr 2026) reports Hong Kong and Macau are not on the list and Taiwan is; an Anthropic spokesperson told the Financial Times in April 2026 that "Claude models have never been officially supported in Hong Kong." [S] — [Anthropic supported regions](https://www.anthropic.com/legal/supported-regions); [Anthropic policy update](https://anthropic.com/news/updating-restrictions-of-sales-to-unsupported-regions); [eimoon summary](https://blog.eimoon.com/p/anthropic-supported-countries-regions-2026-04/); [claudeainews](https://www.claudeainews.com/news/goldman-sachs-claude-hong-kong-block.html)
- Alibaba Model Studio offers Paraformer/Fun-ASR/SenseVoice speech recognition with Cantonese and dialect support and Qwen visual-understanding models with image and video input. [S] — [Aliyun recording recognition](https://help.aliyun.com/zh/model-studio/recording-file-recognition); [Aliyun Qwen-VL API](https://help.aliyun.com/zh/dashscope/developer-reference/tongyi-qianwen-vl-api)
- DeepSeek-OCR placed last (79%) on one small cursive handwriting benchmark. [F via LlamaIndex] — [LlamaIndex](https://www.llamaindex.ai/insights/best-ocr-for-handwritten-forms)

### Inferences
- For the `hk_cn` profile, handwriting reads should go to a Qwen vision model rather than DeepSeek's OCR/vision, pending an internal eval; the single data point on DeepSeek-OCR is weak but points that way.
- Gemini (best single handwriting data point, native video) and Google Chirp are also not usable for mainland tenants and their Hong Kong availability is unverified; do not design intake features that only work on Gemini.
- The existing rule (one eval set run on both profiles before any model change) should be extended with a multi-format eval set: handwritten sheets, voice notes per language, annotated photos, chat screenshots.

### Gaps
- OpenAI's supported-countries status for Hong Kong: not confirmed here (search returned only a general statement that OpenAI blocks unsupported territories).
- Google Gemini API and Deepgram availability in Hong Kong: not checked.
- Qwen-VL and Qwen3-Omni handwriting and audio accuracy on Bengali, Vietnamese and Hindi: no data found.
