# Mera Portal

Jobs, university, goals aur tasks ek jagah: kya ho gaya, kya reh gaya, aur agla kaam kya hai.

## Computer par chalana

`index.html` par double click karein. Data isi browser mein save hota hai. Settings mein "Backup download" hai.

## Google Sheet aur login jorna

1. Jobs wali Google Sheet kholein, phir **Extensions > Apps Script**. `google/Code.gs` ka poora code wahan paste karke save karein.
2. **Deploy > New deployment > Web app**. "Execute as": **Me**. "Who has access": **Anyone**. Google ijazat maangega. Milne wala URL (aakhir mein `/exec`) `config.js` mein `apiUrl` mein lagayein.
3. Sheet ko refresh karein. Upar **Portal > Email aur password set karein** se apna login banayein.
4. Pehle computer wala portal kholein aur login karein. Aap ka mojooda data Sheet mein chala jayega. Us ke baad phone ya kisi aur computer se login karein.

"Anyone" ka matlab hai ke URL khul sakta hai, lekin data sirf email aur password se milta hai. 5 ghalat koshishon par login 15 minute band ho jata hai.

Sheet mein "Portal Jobs", "Portal University", "Portal Goals" aur "Portal Tasks" naam ke tabs bante hain. `Sheet1` badli nahi jati. Us mein nayi job ka link daalein to woh portal mein khud aa jati hai.

`Code.gs` badlein to **Deploy > Manage deployments > Edit > New version** karein, taake URL wohi rahe.

## Deploy

Static site hai, koi build nahi. GitHub Pages: **Settings > Pages > Deploy from a branch > main**.

`private/` folder mein zaati data hai. Yeh `.gitignore` mein hai, isay GitHub par upload na karein.
