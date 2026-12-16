import React from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { ChevronRight, HelpCircle, LogOut, Moon, Settings, Sun, X } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useTenantContext } from '../../contexts/TenantContext';
import { usePlanosContext } from '../../contexts/PlanosContext';
import { useAppearance } from '../../contexts/AppearanceContext';
import { isMasterEmail } from '../../services/adminService';
import { canAccessRoute } from '../../utils/rbac';
import { menuItems } from './sidebarConfig';

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

export const MobileDrawer: React.FC<Props> = ({ isOpen, onClose }) => {
  const navigate = useNavigate();
  const { user, perfil_acesso: authPerfil, logout } = useAuth();
  const { tenantAtivo, isMaster: isMasterTenant } = useTenantContext();
  const { temAcessoModulo } = usePlanosContext();
  const { theme, setTheme } = useAppearance();

  if (!isOpen) return null;

  const isMaster = Boolean(
    isMasterTenant ||
    (user && (
      isMasterEmail(user.email) ||
      user.user_metadata?.role === 'master' ||
      user.user_metadata?.is_master === true ||
      user.user_metadata?.is_super_admin === true
    ))
  );

  const perfil = tenantAtivo?.perfil_acesso || user?.perfil_acesso || authPerfil || 'ADMIN';
  const visibleMenuItems = menuItems.filter((item) => {
    if (perfil === 'OPERADOR') return ['/bde', '/comercial', '/checklist', '/abastecimento', '/producao'].includes(item.to);
    if (perfil === 'OPERACIONAL') return ['/producao', '/bde', '/checklist'].includes(item.to);
    return isMaster || canAccessRoute(perfil, item.to);
  });

  const go = (path: string) => { navigate(path); onClose(); };
  const userName = (user?.user_metadata?.nome as string) || user?.email?.split('@')[0] || 'Usuário';

  return (
    <div className="lg:hidden fixed inset-0 z-50 flex">
      <div className="w-[82%] max-w-xs h-full bg-slate-900 text-slate-100 flex flex-col shadow-2xl border-r border-slate-800 overflow-y-auto">
        <div className="p-4 border-b border-slate-800 flex items-center justify-between gap-2">
          <button type="button" onClick={() => go('/minha-empresa')} className="flex items-center gap-3 text-left min-w-0 flex-1">
            <div className="w-10 h-10 rounded-xl bg-white p-1 flex items-center justify-center shrink-0">
              <img src={tenantAtivo?.logo_url || '/logo-icon.png'} alt="Logo" className="w-full h-full object-contain rounded-lg" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold uppercase tracking-wide text-amber-400 truncate">{tenantAtivo?.nome || 'TerraGest ERP'}</p>
              <p className="text-xs font-medium text-slate-300 truncate">{userName}</p>
            </div>
          </button>
          <button type="button" onClick={onClose} aria-label="Fechar" className="p-1.5 text-slate-400 hover:text-white cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          <p className="px-3 pt-1 pb-1.5 text-[10px] font-bold text-slate-400 uppercase tracking-wider">Módulos do Sistema</p>
          {visibleMenuItems.map((item) => {
            const Icon = item.icon;
            const bloqueadoPorPlano = !temAcessoModulo(tenantAtivo?.plano, item.to, isMaster);
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                onClick={onClose}
                className={({ isActive }) =>
                  `w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-medium transition-all ${
                    isActive
                      ? 'bg-emerald-600 text-white shadow-md font-semibold'
                      : item.destaque
                      ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30 font-bold'
                      : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
                  }`
                }
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate flex-1">{item.label}</span>
                {bloqueadoPorPlano ? (
                  <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-bold text-amber-400">PRO</span>
                ) : (
                  <ChevronRight className="w-3.5 h-3.5 opacity-50 shrink-0" />
                )}
              </NavLink>
            );
          })}

          <div className="pt-3 mt-3 border-t border-slate-800 space-y-1">
            <p className="px-3 pb-1 text-[10px] font-bold text-slate-400 uppercase tracking-wider">Preferências</p>
            <button type="button" onClick={() => go('/minha-empresa')} className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs text-slate-300 hover:bg-slate-800/70 cursor-pointer">
              <Settings className="w-4 h-4 shrink-0 text-slate-400" /><span className="flex-1 text-left">Minha Empresa & Configurações</span><ChevronRight className="w-3.5 h-3.5 opacity-50" />
            </button>
            <button type="button" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs text-slate-300 hover:bg-slate-800/70 cursor-pointer">
              {theme === 'dark' ? <Sun className="w-4 h-4 shrink-0 text-amber-400" /> : <Moon className="w-4 h-4 shrink-0 text-slate-400" />}
              <span className="flex-1 text-left">{theme === 'dark' ? 'Modo claro' : 'Modo escuro'}</span><ChevronRight className="w-3.5 h-3.5 opacity-50" />
            </button>
            <a href="https://wa.me/5599981228668?text=Ol%C3%A1%2C%20preciso%20de%20ajuda%20no%20TerraGest%20ERP" target="_blank" rel="noreferrer" className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs text-slate-300 hover:bg-slate-800/70">
              <HelpCircle className="w-4 h-4 shrink-0 text-emerald-400" /><span className="flex-1 text-left">Preciso de ajuda (WhatsApp)</span><ChevronRight className="w-3.5 h-3.5 opacity-50" />
            </a>
            <button type="button" onClick={async () => { onClose(); await logout(); }} className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs text-rose-300 hover:bg-rose-500/10 cursor-pointer">
              <LogOut className="w-4 h-4 shrink-0 text-rose-400" /><span className="flex-1 text-left">Sair da conta</span><ChevronRight className="w-3.5 h-3.5 opacity-50" />
            </button>
          </div>
        </nav>
      </div>
      <div onClick={onClose} className="flex-1 bg-black/60 backdrop-blur-xs" />
    </div>
  );
};
