# Making subtitles

[← README](../README.md)

![The Make subtitles dialog, with the spoken language and the language to translate to](screenshots/make-subtitles.png)

Make Subtitles… in the settings writes down what is said in a video, for files on your computer. You can keep watching: it starts where you are, works ahead, and follows when you skip to another part. The subtitles are made on your device; the video and its sound aren't sent anywhere.

- **Language**: detected from a few places in the video, or choose it yourself, which is quicker. Your choice is remembered for the next video, so change it when that one is in another language. A video in more than one language comes out less well.
- **Translation** to one of the languages set in your browser, by the browser itself ([Translator API](https://developer.chrome.com/docs/ai/translator-api)). It downloads a language pack the first time. Where the browser can't translate, the choice is missing or the subtitles stay as spoken.
- **Saving**: when they are ready, the app offers to save them as `.srt`; Save Subtitles in the settings does the same. In Chrome and Edge the save dialog opens in the folder of the video, elsewhere they are downloaded. Next to the video, they are picked up by themselves when you open its folder, or when it's in a folder you chose for finding subtitles. Subtitles that aren't saved are gone when another video starts.
- **With a graphics card** the browser can use (WebGPU), it runs [Whisper](https://github.com/openai/whisper) large-v3-turbo: a download of about 600 MB (800 MB for some older cards), and about 1.5 GB of the card's memory while it works. On a GeForce RTX 4070 SUPER it took about a tenth of the video's length.
- **Without one**, the processor runs the smaller Whisper small (280 MB), which makes more mistakes. On a fast desktop processor it took a bit under half of the video's length while playing; a slower one may not keep up. On Linux, browsers often have WebGPU turned off.
- **Expect mistakes**, most of all in names, with loud music, or when people talk at the same time.

The models come from [Hugging Face](https://huggingface.co/onnx-community) and stay in the browser's storage for this site; clearing the site's data removes them. They run with [Transformers.js](https://huggingface.co/docs/transformers.js), and [Silero VAD](https://github.com/snakers4/silero-vad) finds where someone speaks.
