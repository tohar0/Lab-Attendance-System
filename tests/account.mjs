import assert from 'node:assert/strict';
import {createAccountScope} from '../app/v3/account.ts';

const account=createAccountScope();
const initial=account.capture();
account.change('A');
assert.equal(initial(),false);
const invite=account.capture();
assert.equal(account.change('A'),false);
assert.equal(invite(),true);
account.change('B');
assert.equal(invite(),false);
const logout=account.capture();
account.change(undefined);
account.change('A');
assert.equal(logout(),false);
assert.equal(invite(),false);
assert.equal(account.capture()(),true);
console.log('Session refresh, account switch and sign-in after logout passed');
