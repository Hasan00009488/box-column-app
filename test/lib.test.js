import test from 'node:test';
import assert from 'node:assert/strict';
import {splitShares,normalizeCode,amountFor,isValidJalaliDate} from '../src/lib.js';

test('exact equal shares',()=>{
  assert.deepEqual(splitShares(100),[34,33,33]);
  assert.deepEqual(splitShares(101),[34,34,33]);
  assert.deepEqual(splitShares(5945900),[1981967,1981967,1981966]);
});
test('example column amount',()=>{
  assert.deepEqual(amountFor(3214,1850),{grams:3214000,amount:5945900});
});
test('duplicate code normalization',()=>{
  assert.equal(normalizeCode(' 1n.c/10 '),'1N.C/10');
  assert.equal(normalizeCode('a  b'),'A B');
});
test('jalali dates',()=>{
  assert.equal(isValidJalaliDate('1405-09-27'),true);
  assert.equal(isValidJalaliDate('1405-12-30'),false);
  assert.equal(isValidJalaliDate('1403-12-30'),true);
  assert.equal(isValidJalaliDate('1405-13-01'),false);
});
