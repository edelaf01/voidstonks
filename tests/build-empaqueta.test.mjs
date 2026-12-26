import { test } from "node:test";
import assert from "node:assert/strict";
import { juntaHojas, grafoEstatico, ponPrecargas } from "../scripts-actu/build-empaqueta.mjs";

test("juntaHojas keeps the order and repoints relative urls", () => {
    const html = `<head>\n  <link rel="stylesheet" href="styles.css" />\n  <link rel="stylesheet" href="css/components/b.css" />\n</head>`;
    const hojas = new Map([
        ["styles.css", "a{background:url(assets/x.webp)}"],
        ["css/components/b.css", "b{background:url(../../assets/y.webp)}c{mask:url(data:image/png;base64,AA)}"],
    ]);
    const r = juntaHojas(html, hojas, "css/app.css");
    assert.equal(r.css, "a{background:url(../assets/x.webp)}b{background:url(../assets/y.webp)}c{mask:url(data:image/png;base64,AA)}");
    assert.deepEqual(r.rutas, ["styles.css", "css/components/b.css"]);
    assert.equal(r.html.match(/stylesheet/g).length, 1);
});

test("juntaHojas refuses to jump over something between sheets", () => {
    const html = `<link rel="stylesheet" href="a.css">\n<style>p{}</style>\n<link rel="stylesheet" href="b.css">\n`;
    assert.throws(() => juntaHojas(html, new Map([["a.css", ""], ["b.css", ""]]), "css/app.css"));
});

test("only static imports are preloaded", () => {
    const modulos = new Map([
        ["js/main.js", `import{a}from"./a.js";import("./tarde.js");`],
        ["js/a.js", `export*from"./sub/b.js";`],
        ["js/sub/b.js", ""],
        ["js/tarde.js", ""],
    ]);
    const rutas = grafoEstatico("js/main.js", modulos);
    assert.deepEqual(rutas, ["js/a.js", "js/sub/b.js"]);
    const html = ponPrecargas(`<body><script type="module" src="js/main.js"></script></body>`, rutas, "js/main.js");
    assert.ok(html.indexOf("modulepreload") < html.indexOf("src=\"js/main.js\""));
});
