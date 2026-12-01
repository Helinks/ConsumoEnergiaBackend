#!/usr/bin/env bash
# Ejecutar desde la raíz del backend. Solo usa una instancia temporal sin red.
set -eu
d=$(mktemp -d)
mariadb-install-db --no-defaults --tmpdir="$d" --datadir="$d/db" --auth-root-authentication-method=normal >"$d/install.log" 2>&1
"$(command -v mariadbd || command -v mysqld)" --no-defaults --tmpdir="$d" --datadir="$d/db" --socket="$d/s" --pid-file="$d/p" --skip-networking >"$d/log" 2>&1 &
pid=$!
trap 'kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true; rm -rf -- "$d"' EXIT
for i in {1..50}; do [ -S "$d/s" ] && break; sleep .1; done
sql=(mariadb --no-defaults --socket="$d/s" -u root)
"${sql[@]}" -e 'CREATE DATABASE pruebas'
"${sql[@]}" pruebas -e 'CREATE TABLE recibo(idRecibo INT PRIMARY KEY,borrado INT); CREATE TABLE recibogas(idReciboGas INT PRIMARY KEY,borrado INT); CREATE TABLE consumo(id INT PRIMARY KEY,Recibo_idRecibo INT); CREATE TABLE consumogas(id INT PRIMARY KEY,ReciboGas_idReciboGas INT); INSERT INTO recibo VALUES(1,0);'
"${sql[@]}" pruebas <sql/historial.sql
"${sql[@]}" pruebas -e 'SELECT * FROM historial_cambio; INSERT INTO recibogas VALUES(1,0); INSERT INTO consumogas VALUES(1,1); UPDATE recibo SET borrado=1 WHERE idRecibo=1; BEGIN; DELETE FROM recibogas; ROLLBACK; SELECT * FROM historial_cambio ORDER BY revision;'
# mysql2 connects over TCP; exercise Express with a disposable fixture pool via a temporary bootstrap.
REC_SOCKET="$d/s" node - <<'JS'
const mysql=require('mysql2/promise');
const pool=mysql.createPool({socketPath:process.env.REC_SOCKET,user:'root',database:'pruebas'});

const path=require.resolve('./src/config/database');
require.cache[path]={id:path,filename:path,loaded:true,exports:pool};
process.env.APP_API_KEY='synthetic-test-only';
process.env.PORT='0';
const http=require('node:http');
const listen=http.Server.prototype.listen;
let server;
http.Server.prototype.listen=function(...args){server=this;return listen.call(this,0,'127.0.0.1',args.at(-1))};
require('./index');
const assert=require('node:assert/strict');
(async()=>{
 await new Promise(r=>server.once('listening',r));
 const url='http://127.0.0.1:'+server.address().port+'/api/historial/cambios';
 const headers={'x-api-key':process.env.APP_API_KEY};
 assert.equal((await fetch(url)).status,401);
 assert.equal((await fetch(url+'?cursor=abc',{headers})).status,400);
 const registrarCambio = require('./src/utils/registrarCambio');
 const conexion = await pool.getConnection();
 try {
   await conexion.beginTransaction();
   for (let i=1;i<=65;i++) await registrarCambio(conexion,'gas',i);
   await registrarCambio(conexion,'energia',1,true);
   await conexion.commit();
   await conexion.beginTransaction();
   await registrarCambio(conexion,'gas',66);
   await conexion.rollback();
 } finally { conexion.release(); }
 let cursor='0',count=0;
 for (;;) {
 const res=await fetch(url+'?cursor='+cursor,{headers});
 assert.equal(res.status,200);
 const {cambios,mas}=await res.json();
 for(const change of cambios){assert(BigInt(change.cursor)>BigInt(cursor));cursor=change.cursor;count++;}
 if(!mas)break;
 }
 assert.equal(count,66);
 assert.deepEqual(await (await fetch(url+'?cursor='+cursor,{headers})).json(),{cambios:[],mas:false});
 console.log('HTTP: autenticación, validación, dos páginas y cursor sin cambios correctos');
})().catch(e=>{console.error(e.message);process.exitCode=1}).finally(async()=>{await pool.end();server.close()});
JS
