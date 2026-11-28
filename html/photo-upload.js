/* On-device photo preparation for the labelled test build. No photo is uploaded. */
window.ProfilePhoto = (() => {
  const decoderUrl = new URL('vendor/heic-to-1.6.7.js', document.currentScript.src).href;
  const MAX_FILE = 20 * 1024 * 1024, MAX_EDGE = 1280, MAX_JPEG = 600 * 1024;
  let decoder;
  function loadImage(source) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      const finish = (error) => {
        clearTimeout(timer); image.onload = image.onerror = null;
        if (error) { image.src = ''; reject(error); }
        else resolve(image);
      };
      const timer = setTimeout(() => finish(new Error('Photo took too long to load. Try a smaller photo.')), 15000);
      image.onload = () => finish(image.naturalWidth && image.naturalHeight ? null : new Error('This image is empty.'));
      image.onerror = () => finish(new Error('This photo could not be opened. Try a JPEG, PNG or another photo.'));
      image.src = source;
    });
  }
  async function validateSource(source) {
    const image = await loadImage(source);
    image.src = '';
  }
  function dimensions(width, height, edge = MAX_EDGE) {
    if (!(width > 0 && height > 0) || !Number.isFinite(width * height)) throw new Error('Invalid photo dimensions.');
    const scale = Math.min(1, edge / Math.max(width, height));
    return {width:Math.max(1,Math.round(width*scale)), height:Math.max(1,Math.round(height*scale))};
  }
  async function isHeic(file) {
    if (/\.(heic|heif)$/i.test(file.name || '') || /image\/hei[cf]/i.test(file.type)) return true;
    const bytes = new Uint8Array(await file.slice(0,64).arrayBuffer());
    const header = String.fromCharCode(...bytes);
    return header.slice(4,8) === 'ftyp' && /heic|heix|hevc|hevx|heim|heis|mif1|msf1/.test(header.slice(8));
  }
  async function convertHeic(file) {
    let timer;
    try {
      decoder ||= import(decoderUrl).catch(error => { decoder = null; throw error; });
      return await Promise.race([
        decoder.then(module => module.heicTo({blob:file,type:'image/jpeg',quality:.9})),
        new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('Conversion timed out. Try a smaller photo.')),60000);})
      ]);
    } catch {
      throw new Error('This iPhone photo could not be converted. Try a different photo or export it as JPEG. Your previous photo is unchanged.');
    } finally { clearTimeout(timer); }
  }
  const jpeg = (canvas, quality) => new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?.size?resolve(blob):reject(new Error('Could not resize this photo.')), 'image/jpeg', quality));
  const asDataURL = blob => new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(reader.result);
    reader.onerror=()=>reject(new Error('Could not read the converted photo.'));
    reader.readAsDataURL(blob);
  });
  async function prepare(file, progress = () => {}) {
    if (!file || !file.size) throw new Error('Choose a photo first.');
    if (file.size > MAX_FILE) throw new Error('Choose a photo smaller than 20 MB.');
    if (/svg/i.test(file.type) || /\.svg$/i.test(file.name || '')) throw new Error('Choose a JPEG, PNG, WebP or iPhone photo.');
    progress('Opening photo…');
    const heic = await isHeic(file);
    let url = URL.createObjectURL(file), image, canvas;
    try {
      try { image = await loadImage(url); }
      catch (error) {
        if (!heic) throw error;
        progress('Converting iPhone photo…');
        URL.revokeObjectURL(url); url = '';
        const converted = await convertHeic(file);
        url = URL.createObjectURL(converted);
        image = await loadImage(url);
      }
      progress('Resizing photo…');
      canvas = document.createElement('canvas');
      let result;
      for (const edge of [MAX_EDGE,960,720]) {
        const size = dimensions(image.naturalWidth,image.naturalHeight,edge);
        canvas.width=size.width; canvas.height=size.height;
        const context=canvas.getContext('2d');
        if(!context)throw new Error('Photo processing is unavailable on this browser.');
        context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);
        context.imageSmoothingEnabled=true;context.imageSmoothingQuality='high';
        context.drawImage(image,0,0,canvas.width,canvas.height);
        for (const quality of [.86,.72,.58]) {
          result=await jpeg(canvas,quality);
          if(result.size<=MAX_JPEG)break;
        }
        if(result.size<=MAX_JPEG)break;
      }
      if(result.size>MAX_JPEG)throw new Error('This photo could not be made small enough. Try another photo.');
      const dataUrl = await asDataURL(result);
      await validateSource(dataUrl);
      return {dataUrl,width:canvas.width,height:canvas.height,bytes:result.size};
    } finally {
      if(url)URL.revokeObjectURL(url);
      if(image)image.src='';
      if(canvas){canvas.width=1;canvas.height=1;}
    }
  }
  return {prepare,validateSource,dimensions};
})();
