import test from 'node:test';
import assert from 'node:assert/strict';
import {nextDir,parseLengthMM,traceEdges,buildPolygon,templateEdges} from '../js/QuickPlan.js';
import {visibleRows} from '../js/WorkspaceModel.js';

test('đọc chiều dài mm, cm, m và dấu phẩy',()=>{assert.equal(parseLengthMM('6000'),6000);assert.equal(parseLengthMM('6,5m'),6500);assert.equal(parseLengthMM('450cm'),4500);assert.equal(parseLengthMM('0'),null);assert.equal(parseLengthMM('abc'),null);});
test('hướng gợi ý rẽ phải 90°',()=>{assert.equal(nextDir([]),'R');assert.equal(nextDir([{dir:'R'}]),'D');assert.equal(nextDir([{dir:'U'}]),'R');});
test('chữ nhật 9000 × 4000 khép kín',()=>{const r=buildPolygon(templateEdges('RECT',9000,4000));assert.equal(r.closedBy,null);assert.deepEqual(r.points,[{x:0,y:0},{x:9,y:0},{x:9,y:4},{x:0,y:4}]);});
test('chữ L của ví dụ 2, bỏ cạnh cuối thì tự khép',()=>{const r=buildPolygon([{dir:'R',len:6000},{dir:'D',len:3000},{dir:'L',len:3000},{dir:'D',len:2000},{dir:'L',len:3000}]);assert.deepEqual(r.points,[{x:0,y:0},{x:6,y:0},{x:6,y:3},{x:3,y:3},{x:3,y:5},{x:0,y:5}]);assert.equal(Math.round(r.closedBy.len),5000);});
test('gộp hai cạnh cùng hướng',()=>assert.equal(buildPolygon([{dir:'R',len:3000},{dir:'R',len:3000},{dir:'D',len:4000},{dir:'L',len:6000},{dir:'U',len:4000}]).points.length,4));
test('cạnh cắt nhau bị báo lỗi',()=>assert.ok(buildPolygon([{dir:'R',len:4000},{dir:'D',len:2000},{dir:'L',len:2000},{dir:'U',len:4000},{dir:'R',len:1000}]).error));
test('cạnh lỗi bị chặn',()=>assert.throws(()=>traceEdges([{dir:'X',len:1}])));
test('tab Đặt mua hiện dòng đặt sản xuất thanh',()=>{const rows=[['h'],['A','Thanh C85','Đặt sản xuất',4500,81],['A','Xương','Cây mua',3000,16],['A','Xương','Mét lắp','',40]];assert.equal(visibleRows(rows,'purchase').length,3);});
