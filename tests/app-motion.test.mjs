import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const script=readFileSync(new URL('../html/app-motion.js',import.meta.url),'utf8');
function setup(reduced=false){
 const media={matches:reduced,addEventListener:(name,fn)=>media.change=fn};
 const document={hidden:false,addEventListener:(name,fn)=>document.change=fn};
 const window={};vm.runInNewContext(script,{window,document,matchMedia:()=>media});
 const animations=[];
 const page=id=>({id,querySelector(){return this.content},content:{animate(frames,options){const a={frames,options,cancelled:false,cancel(){this.cancelled=true;this.oncancel?.()}};animations.push(a);return a}}});
 return {window,document,media,page,animations};
}
test('page motion uses content opacity without changing viewport geometry',()=>{
 const f=setup();f.window.AppMotion.navigate(f.page('screen-home'),f.page('screen-wallet'));
 assert.equal(f.animations.length,1);assert.equal(f.animations[0].options.duration,280);
 assert.deepEqual(Object.keys(f.animations[0].frames[0]),['opacity']);
 f.animations[0].onfinish();assert.equal(f.animations[0].cancelled,true);
});
test('rapid navigation cancels the previous transition',()=>{
 const f=setup();const from=f.page('screen-home'),next=f.page('screen-wallet');
 f.window.AppMotion.navigate(from,next);f.window.AppMotion.navigate(next,from);
 assert.equal(f.animations[0].cancelled,true);assert.equal(f.animations[1].cancelled,false);
});
test('does not duplicate login, licence or same-page transitions',()=>{
 const f=setup(),home=f.page('screen-home');
 for(const [a,b] of [[null,home],[home,home],[f.page('screen-splash'),home],[home,f.page('screen-splash')],[home,f.page('screen-license')]]) f.window.AppMotion.navigate(a,b);
 assert.equal(f.animations.length,0);
});
test('respects reduced motion and hidden documents',()=>{
 const f=setup(true);f.window.AppMotion.navigate(f.page('a'),f.page('b'));assert.equal(f.animations.length,0);
 f.media.matches=false;f.document.hidden=true;f.window.AppMotion.navigate(f.page('a'),f.page('b'));assert.equal(f.animations.length,0);
});
test('backgrounding and motion preference changes cancel active animation',()=>{
 const f=setup();f.window.AppMotion.navigate(f.page('a'),f.page('b'));f.media.change();assert.equal(f.animations[0].cancelled,true);
 f.window.AppMotion.navigate(f.page('b'),f.page('a'));f.document.hidden=true;f.document.change();assert.equal(f.animations[1].cancelled,true);
});
test('all inline app scripts still parse',()=>{
 const html=readFileSync(new URL('../html/index.html',import.meta.url),'utf8');
 for(const match of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)){if(match[1].trim())new vm.Script(match[1]);}
});
