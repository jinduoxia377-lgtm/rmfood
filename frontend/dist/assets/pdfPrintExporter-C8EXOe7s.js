function e(e,t={}){try{let n=window.open(``,`_blank`,`width=860,height=1100`);if(!n){t.onError?.(`浏览器阻止了打印窗口，请允许弹出窗口后重试`);return}t.title&&(n.document.title=t.title),n.document.open(),n.document.write(e),n.document.close(),setTimeout(()=>{try{n.focus(),n.print()}catch{t.onError?.(`调用系统打印失败，请手动使用浏览器打印功能`)}},300),t.onSuccess?.()}catch(e){t.onError?.(e instanceof Error?e.message:`PDF 导出失败`)}}function t(e,t=`学术报告`){return`<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <title>${t}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: SimSun, "Songti SC", "Noto Serif SC", serif; font-size: 12pt; line-height: 1.8; color: #1f2937; background: #f3f4f6; padding: 20px; }
    .report-container { max-width: 210mm; margin: 0 auto; background: #fff; padding: 25mm 25mm 25mm 30mm; box-shadow: 0 4px 20px rgba(0,0,0,0.1); }
    h1 { font-size: 22pt; text-align: center; margin-bottom: 0.8em; }
    h2 { font-size: 16pt; margin: 1.2em 0 0.6em; color: #003E87; border-bottom: 2px solid #003E87; padding-bottom: 0.3em; }
    h3 { font-size: 14pt; margin: 1em 0 0.5em; }
    p { margin-bottom: 0.8em; text-align: justify; }
    table { width: 100%; border-collapse: collapse; margin: 1em 0; }
    th, td { border: 1px solid #ccc; padding: 6px 10px; font-size: 10pt; }
    th { background: #f0f4f8; }
    @media print {
      body { background: #fff; padding: 0; }
      .report-container { max-width: none; box-shadow: none; }
      @page { size: A4; margin: 20mm; }
    }
  </style>
</head>
<body>
  <div class="report-container">${e}</div>
</body>
</html>`}export{t as n,e as t};