import { validateSync } from 'class-validator';
import { CreateUsuarioDto } from './create-usuario.dto';

describe('validação de CPF no cadastro', () => {
  function errosDocumento(cpfCnpj: string) {
    const dto = new CreateUsuarioDto();
    dto.cpfCnpj = cpfCnpj;
    return validateSync(dto).filter((erro) => erro.property === 'cpfCnpj');
  }

  it('aceita CPF válido e mantém o tratamento de CNPJ', () => {
    expect(errosDocumento('52998224725')).toHaveLength(0);
    expect(errosDocumento('12345678000199')).toHaveLength(0);
  });

  it('rejeita dígitos incorretos e sequências repetidas', () => {
    expect(errosDocumento('52998224724')).not.toHaveLength(0);
    expect(errosDocumento('00000000000')).not.toHaveLength(0);
  });
});

describe('validação de telefone obrigatório no cadastro', () => {
  function errosTelefone(telefone?: string) {
    const dto = new CreateUsuarioDto();
    if (telefone !== undefined) {
      dto.telefone = telefone;
    }
    return validateSync(dto).filter((erro) => erro.property === 'telefone');
  }

  it('rejeita cadastro sem telefone ou com formato inválido', () => {
    expect(errosTelefone(undefined)).not.toHaveLength(0);
    expect(errosTelefone('')).not.toHaveLength(0);
    expect(errosTelefone('11999')).not.toHaveLength(0);
  });

  it('aceita telefone válido com 10 ou 11 dígitos', () => {
    expect(errosTelefone('1133334444')).toHaveLength(0);
    expect(errosTelefone('11999998888')).toHaveLength(0);
  });
});
