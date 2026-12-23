"""Two-session regression tests on the disposable Supabase CLI database only."""
import os
import select
import subprocess
import time
import uuid

DB = "postgresql://postgres:postgres@127.0.0.1:54322/postgres"
PSQL = ["psql", DB, "-X", "-qAt", "-v", "ON_ERROR_STOP=1", "-v", "VERBOSITY=verbose"]


def run(sql):
    result = subprocess.run(PSQL, input=sql, text=True, capture_output=True, timeout=30)
    if result.returncode:
        raise RuntimeError("psql falhou: " + result.stderr)
    return result.stdout.strip()


def race(first, second, expected_codes):
    """Prove session B waits on an uncommitted conflicting write from A."""
    app = "autoclean_race_" + uuid.uuid4().hex
    a = subprocess.Popen(PSQL, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                         stderr=subprocess.PIPE, text=True)
    b = None
    try:
        a.stdin.write("begin; set local statement_timeout='20s';\n" + first + "\nselect 'ready';\n")
        a.stdin.flush()
        if not select.select([a.stdout], [], [], 10)[0] or a.stdout.readline().strip() != "ready":
            raise AssertionError("A não concluiu a escrita inicial")
        b = subprocess.Popen(
            PSQL + ["-c", "set statement_timeout='20s'; " + second],
            stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
            env={**os.environ, "PGAPPNAME": app},
        )
        deadline = time.monotonic() + 10
        while time.monotonic() < deadline:
            if run(f"select exists(select from pg_stat_activity where application_name='{app}' and wait_event_type='Lock');") == "t":
                break
            if b.poll() is not None:
                raise AssertionError("B terminou antes de aguardar a transação A: " + b.communicate()[1])
            time.sleep(0.1)
        else:
            raise AssertionError("B não aguardou o conflito esperado")
        a.stdin.write("commit;\n\\q\n")
        a.stdin.flush()
        a.wait(timeout=10)
        if a.returncode != 0:
            raise AssertionError("A não confirmou a transação: " + a.stderr.read())
        _, err = b.communicate(timeout=20)
        if b.returncode == 0 or not any(code in err for code in expected_codes):
            raise AssertionError("B deveria rejeitar a gravação concorrente: " + err)
    finally:
        for process in (b, a):
            if process is not None and process.poll() is None:
                process.kill()
                process.wait(timeout=5)


def main():
    loja, serv, bairro, lav, lav2, a, b = [str(uuid.uuid4()) for _ in range(7)]
    slug = "race-" + loja
    inicio = "((current_date+2)+time '10:00') at time zone 'America/Fortaleza'"
    try:
        run(f"""
        begin;
        insert into auth.users(id,email) values('{loja}','{loja}@example.invalid');
        insert into public.negocios(user_id,nome,slug,telefone) values('{loja}','Teste concorrência','{slug}','85999123456');
        insert into public.servicos(id,user_id,nome,preco,minutos) values('{serv}','{loja}','Teste',80,60);
        insert into public.bairros(id,user_id,nome) values('{bairro}','{loja}','Centro');
        insert into public.lavadores(id,user_id,nome,telefone) values
          ('{lav}','{loja}','Lavador 1','85999123451'),
          ('{lav2}','{loja}','Lavador 2','85999123452');
        insert into public.agendamentos(id,user_id,servico_id,bairro_id,cliente,telefone,endereco,inicio,status,valor) values
          ('{a}','{loja}','{serv}','{bairro}','Cliente um','85999123453','Rua Teste 10',{inicio},'confirmado',80),
          ('{b}','{loja}','{serv}','{bairro}','Cliente dois','85999123454','Rua Teste 20',{inicio},'confirmado',80);
        commit;
        """)
        auth = f"set local role authenticated; set local request.jwt.claim.sub='{loja}';"
        race(f"{auth} update public.agendamentos set lavador_id='{lav}' where id='{a}';",
             f"begin; {auth} update public.agendamentos set lavador_id='{lav}' where id='{b}'; commit;",
             ["23P01"])
        assert run(f"select count(*) from public.agendamentos where user_id='{loja}' and lavador_id='{lav}';") == "1"
        print("OK: duas sessões tentando atribuir o mesmo lavador")

        def pedido(hora, telefone, doc):
            return f"""do $$ begin
              perform public.solicitar_lavagem_com_comprovante(
                '{slug}','{serv}','{bairro}',null,'Cliente teste','{telefone}','Rua Teste 50',
                ((current_date+3)+time '{hora}') at time zone 'America/Fortaleza',
                false,false,false,null,'ABC1D23','TESTE',false,'{doc}');
              end $$;"""

        # Different phone numbers and non-overlapping slots: only the pending
        # identity rule should prevent the second booking for the same document.
        race("set local role anon; " + pedido("10:00", "85999123455", "52998224725"),
             "begin; set local role anon; " + pedido("13:00", "85999123456", "52998224725") + " commit;",
             ["23505", "23P01"])
        assert run(f"select count(*) from public.agendamentos where user_id='{loja}' and status='pendente' and cliente_documento='52998224725';") == "1"
        print("OK: duas sessões solicitando para o mesmo documento")

        # A pending booking already occupies 10:00 on day +3. Only one of
        # the two other clients may obtain the last available slot.
        race("set local role anon; " + pedido("10:00", "85999123457", "11122233344"),
             "begin; set local role anon; " + pedido("10:00", "85999123458", "22233344455") + " commit;",
             ["23P01"])
        assert run(f"""select count(*) from public.agendamentos where user_id='{loja}'
          and status<>'cancelado'
          and inicio=((current_date+3)+time '10:00') at time zone 'America/Fortaleza';""") == "2"
        print("OK: duas sessões disputando a última vaga")

        race("set local role anon; " + pedido("14:00", "85999123459", "33344455566"),
             "begin; set local role anon; " + pedido("16:00", "85999123459", "44455566677") + " commit;",
             ["23505", "23P01"])
        assert run(f"select count(*) from public.agendamentos where user_id='{loja}' and status='pendente' and telefone='85999123459';") == "1"
        print("OK: duas sessões solicitando para o mesmo telefone")
    finally:
        # Isolated generated account; also clean up on assertions.
        run(f"""begin;
          delete from public.recebimentos where user_id='{loja}';
          delete from public.cobrancas where user_id='{loja}';
          delete from public.agendamentos where user_id='{loja}';
          delete from auth.users where id='{loja}';
          commit;""")


if __name__ == "__main__":
    main()
