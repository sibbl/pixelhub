import {createServer} from 'node:http';
import {resolve} from 'node:path';
import {Server} from 'colyseus';
import express from 'express';
import {ROOM_NAME} from '@pixelhub/shared';
import {KartRoom} from './rooms/KartRoom';
import {WorldRoom} from './rooms/WorldRoom';

const site=resolve(process.argv[2]??'client/dist');
const port=Number(process.env.PORT??5175);
if(!Number.isInteger(port)||port<1024||port>65535)throw new Error('Invalid preview port.');
const app=express();
app.disable('x-powered-by');
app.get('/health',(_req,res)=>{res.json({status:'ok',mode:'local-kart-preview'});});
app.use(express.static(site));
const server=new Server({server:createServer(app),greet:false});
server.define('kart',KartRoom).filterBy(['course']);
server.define(ROOM_NAME,WorldRoom);
server.listen(port,'127.0.0.1').then(()=>console.log('PixelHub: http://127.0.0.1:'+port+'/kart.html'))
 .catch(err=>{console.error(err);process.exit(1);});
