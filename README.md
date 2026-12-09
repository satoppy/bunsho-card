# 文章カード (Bunsho Card)

Turn a short message into an illustrated card. Write your own text or pick a Japanese question, choose from 27 backgrounds, then copy the card or save it as a PNG.

[Try Bunsho Card](https://bunshocard.satoppy.com/)

![Bunsho Card with a cloud-shaped text area and a small ghost character.](images/ogp.png)

## How to use

1. Write a message in **文章を書く** (“Write your text”), or choose **日常の質問** (“Everyday question”) or **季節の質問** (“Seasonal question”).
2. Choose a background to preview your card.
3. Copy the image to paste into a social media post, or save it as a 1032 × 516 PNG.

## Run locally

With PHP 8.1 or later on your PATH, run this command from the project directory:

```sh
php -S 127.0.0.1:8888 -t .
```

Open http://127.0.0.1:8888/ in your browser.

## Deployment

Upload `index.html`, `style.css`, `main.js`, `api.php`, `.htaccess`, `images/`, and `includes/` to the document root for `bunshocard.satoppy.com`. Use PHP 8.1 or later.

Full-size backgrounds in `images/backgrounds/` use the same filenames as their previews in `images/thumbnails/`. The browser loads both directly. The question API reads `includes/topic-presets.php` from the same installation.
