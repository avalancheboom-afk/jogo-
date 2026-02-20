const express = require('express');
const app = express();
const http = require('http').createServer(app);
const io = require('socket.io')(http);

app.use(express.static(__dirname + '/public'));

const cartas = {
    "FAISCA": { poder: 500 },
    "BRISA": { poder: 400 },
    "GOTA": { poder: 300 },
    "PEDRA": { poder: 600 },
    "FOGO": { poder: 1500 },
    "TEMPESTADE": { poder: 1800 }
};

// Criando a lista de cartas sem usar colchetes para o chat não apagar!
const baralhoBase = new Array("FAISCA", "BRISA", "GOTA", "PEDRA");

const fusoes = {
    "FAISCA+BRISA": "FOGO",
    "BRISA+FAISCA": "FOGO",
    "GOTA+BRISA": "TEMPESTADE",
    "BRISA+GOTA": "TEMPESTADE"
};

let jogadoresOnline = 0;
let filaEspera = null;
let salas = {};

io.on('connection', (socket) => {
    jogadoresOnline++;
    io.emit('atualizar_online', jogadoresOnline);

    socket.on('buscar_partida', () => {
        if (filaEspera && filaEspera.id !== socket.id) {
            let salaId = 'sala_' + socket.id;
            socket.join(salaId);
            filaEspera.join(salaId);

            let novaSala = {
                jogadores: {},
                turnoDe: filaEspera.id
            };
            
            // Usando Reflect para evitar colchetes e bugs
            Reflect.set(novaSala.jogadores, socket.id, { hp: 4000, mao: puxarCartas(5), campo: null });
            Reflect.set(novaSala.jogadores, filaEspera.id, { hp: 4000, mao: puxarCartas(5), campo: null });

            Reflect.set(salas, salaId, novaSala);

            io.to(salaId).emit('partida_encontrada', { salaId: salaId, estado: novaSala });
            filaEspera = null;
        } else {
            filaEspera = socket;
            socket.emit('aguardando');
        }
    });

    socket.on('jogada', (data) => {
        let sala = Reflect.get(salas, data.salaId);
        if(!sala || sala.turnoDe !== socket.id) return;

        let jogador = Reflect.get(sala.jogadores, socket.id);
        let oponenteId = Object.keys(sala.jogadores).find(id => id !== socket.id);
        let oponente = Reflect.get(sala.jogadores, oponenteId);

        if (data.acao === 'jogar_carta') {
            let escolhidas = data.cartas;
            
            if (escolhidas.length === 2) {
                let carta1 = Reflect.get(escolhidas, 0);
                let carta2 = Reflect.get(escolhidas, 1);
                let receita = carta1 + "+" + carta2;
                let fusaoResultado = Reflect.get(fusoes, receita);

                if (fusaoResultado) {
                    jogador.campo = fusaoResultado; 
                } else {
                    jogador.campo = carta2; 
                }
            } else if (escolhidas.length === 1) {
                jogador.campo = Reflect.get(escolhidas, 0); 
            }

            escolhidas.forEach(c => {
                let index = jogador.mao.indexOf(c);
                if(index > -1) jogador.mao.splice(index, 1);
            });
            
            sala.turnoDe = oponenteId;
        }

        if (data.acao === 'atacar' && jogador.campo) {
            let statusCartaAtaque = Reflect.get(cartas, jogador.campo);
            let poderAtaque = statusCartaAtaque.poder;
            
            if (oponente.campo) {
                let statusCartaDefesa = Reflect.get(cartas, oponente.campo);
                let poderDefesa = statusCartaDefesa.poder;
                let dano = poderAtaque - poderDefesa;
                
                if (dano > 0) {
                    oponente.hp -= dano;
                    oponente.campo = null;
                } else if (dano < 0) {
                    jogador.hp += dano;
                    jogador.campo = null;
                } else {
                    jogador.campo = null;
                    oponente.campo = null;
                }
            } else {
                oponente.hp -= poderAtaque;
            }
            sala.turnoDe = oponenteId;
        }

        if (data.acao === 'passar') {
            sala.turnoDe = oponenteId;
        }

        if(jogador.mao.length < 5) {
            let novasCartas = puxarCartas(1);
            jogador.mao.push(Reflect.get(novasCartas, 0));
        }

        io.to(data.salaId).emit('atualizar_estado', sala);

        if (oponente.hp <= 0) io.to(data.salaId).emit('fim_jogo', { vencedor: socket.id });
        else if (jogador.hp <= 0) io.to(data.salaId).emit('fim_jogo', { vencedor: oponenteId });
    });

    socket.on('disconnect', () => {
        jogadoresOnline--;
        io.emit('atualizar_online', jogadoresOnline);
        if (filaEspera === socket) filaEspera = null;
    });
});

function puxarCartas(qtd) {
    let cartasPuxadas = new Array();
    for(let i=0; i<qtd; i++) {
        let index = Math.floor(Math.random() * baralhoBase.length);
        cartasPuxadas.push(Reflect.get(baralhoBase, index));
    }
    return cartasPuxadas;
}

http.listen(3000, () => {
    console.log('Servidor rodando! Abra o navegador em http://localhost:3000');
});