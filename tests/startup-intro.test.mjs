import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('entry pages open without the launch overlay and retain the yellow demo label',()=>{
  for(const name of ['index.html','access-entry.html']){
    const html=readFileSync(new URL('../html/'+name,import.meta.url),'utf8');
    assert.ok(!html.includes('demo-launch'));
    assert.ok(html.includes('id="demo-watermark"'));
    assert.ok(html.includes('>DEMO TESTING BUILD</div>'));
    assert.ok(html.includes('/demo-label.css?v=3'));
  }
});
