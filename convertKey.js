const fs = require('fs');
const key = fs.readFileSync('./a-12-devforum-firebase-adminsdk-fbsvc-09830aea6b.json', 'utf8')
const base64 = Buffer.from(key).toString('base64')
// console.log(base64);