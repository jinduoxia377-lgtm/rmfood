import React from 'react';
import { useTranslation } from 'react-i18next';
import { Input } from '@/components/ui';
import { FormField } from './FormField';
import type { PersonalInfoFormData, FormValidationErrors } from '../types/user';
import {
  UserCircle, Mail, Phone, Building2, Briefcase,
  Globe, Github, Linkedin,
} from 'lucide-react';

interface PersonalInfoFormProps {
  data: PersonalInfoFormData;
  errors: FormValidationErrors;
  onChange: <K extends keyof PersonalInfoFormData>(key: K, value: PersonalInfoFormData[K]) => void;
  disabled?: boolean;
}

export const PersonalInfoForm: React.FC<PersonalInfoFormProps> = ({
  data,
  errors,
  onChange,
  disabled = false,
}) => {
  const { t } = useTranslation();
  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-sm font-semibold text-[var(--text-primary)] mb-[var(--space-apple-md)]">
          {t('pages.settings.profileForm.basicInfo')}
        </h3>
        <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-4">
          <FormField label={t('pages.settings.profileForm.name')} error={errors.fullName} required>
            <Input
              value={data.fullName}
              onChange={(e) => onChange('fullName', e.target.value)}
              prefix={<UserCircle className="w-4 h-4" />}
              placeholder={t('pages.settings.profileForm.namePh')}
              disabled={disabled}
              error={!!errors.fullName}
              autoComplete="name"
              enterKeyHint="next"
            />
          </FormField>

          <FormField label={t('pages.settings.profileForm.email')} error={errors.email} required>
            <Input
              type="email"
              value={data.email}
              onChange={(e) => onChange('email', e.target.value)}
              prefix={<Mail className="w-4 h-4" />}
              placeholder={t('pages.settings.profileForm.emailPh')}
              disabled={disabled}
              error={!!errors.email}
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              autoCorrect="off"
              enterKeyHint="next"
            />
          </FormField>

          <FormField label={t('pages.settings.profileForm.phone')} error={errors.phone}>
            <Input
              type="tel"
              value={data.phone}
              onChange={(e) => onChange('phone', e.target.value)}
              prefix={<Phone className="w-4 h-4" />}
              placeholder={t('pages.settings.profileForm.phonePh')}
              disabled={disabled}
              error={!!errors.phone}
              inputMode="tel"
              autoComplete="tel"
              enterKeyHint="next"
            />
          </FormField>

          <FormField label={t('pages.settings.profileForm.department')} error={errors.department}>
            <Input
              value={data.department}
              onChange={(e) => onChange('department', e.target.value)}
              prefix={<Building2 className="w-4 h-4" />}
              placeholder={t('pages.settings.profileForm.departmentPh')}
              disabled={disabled}
              enterKeyHint="next"
            />
          </FormField>

          <FormField label={t('pages.settings.profileForm.position')} error={errors.position}>
            <Input
              value={data.position}
              onChange={(e) => onChange('position', e.target.value)}
              prefix={<Briefcase className="w-4 h-4" />}
              placeholder={t('pages.settings.profileForm.positionPh')}
              disabled={disabled}
              enterKeyHint="next"
            />
          </FormField>
        </div>
      </div>

      <div>
        <h3 className="text-sm font-semibold text-[var(--text-primary)] mb-[var(--space-apple-md)]">
          {t('pages.settings.profileForm.bioTitle')}
        </h3>
        <FormField label={t('pages.settings.profileForm.bio')} error={errors.bio}>
          <div className="relative">
            {/* A-26: 外层 FormField 的 <label> 没有 htmlFor，而它下面是 <div> 包壳，FormField 自动挂 aria-labelledby 挂不到真正的控件上，所以这里显式命名。 */}
            <textarea
              aria-label={t('pages.settings.profileForm.bioAria')}
              value={data.bio}
              onChange={(e) => onChange('bio', e.target.value)}
              placeholder={t('pages.settings.profileForm.bioPh')}
              disabled={disabled}
              rows={4}
              maxLength={500}
              className={`
                w-full px-[var(--space-apple-sm)] py-2 pr-12 rounded-[var(--radius-Apple-sm)] border bg-[var(--bg-secondary)]
                text-[var(--text-primary)] text-sm
                placeholder:text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]
                focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)] focus:border-[var(--color-primary)]
                disabled:opacity-50 disabled:cursor-not-allowed
                resize-none
                ${errors.bio
                  ? 'border-danger-400 focus:ring-danger-500'
                  : 'border-[var(--border-color)]'
                }
              `}
            />
            <span className="absolute bottom-2 right-3 text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">
              {data.bio.length}/500
            </span>
          </div>
        </FormField>
      </div>

      <div>
        <h3 className="text-sm font-semibold text-[var(--text-primary)] mb-[var(--space-apple-md)]">
          {t('pages.settings.profileForm.socialTitle')}
        </h3>
        <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-4">
          <FormField label={t('pages.settings.profileForm.website')} error={errors.website}>
            <Input
              type="url"
              value={data.website}
              onChange={(e) => onChange('website', e.target.value)}
              prefix={<Globe className="w-4 h-4" />}
              placeholder={t('pages.settings.profileForm.websitePh')}
              disabled={disabled}
              error={!!errors.website}
              inputMode="url"
              autoCapitalize="none"
              autoCorrect="off"
              enterKeyHint="next"
            />
          </FormField>

          <FormField label={t('pages.settings.profileForm.github')} error={errors.github}>
            <Input
              type="url"
              value={data.github}
              onChange={(e) => onChange('github', e.target.value)}
              prefix={<Github className="w-4 h-4" />}
              placeholder={t('pages.settings.profileForm.githubPh')}
              disabled={disabled}
              error={!!errors.github}
              inputMode="url"
              autoCapitalize="none"
              autoCorrect="off"
              enterKeyHint="next"
            />
          </FormField>

          <FormField label="LinkedIn" error={errors.linkedin}>
            <Input
              type="url"
              value={data.linkedin}
              onChange={(e) => onChange('linkedin', e.target.value)}
              prefix={<Linkedin className="w-4 h-4" />}
              placeholder="linkedin.com/in/username"
              disabled={disabled}
              error={!!errors.linkedin}
              inputMode="url"
              autoCapitalize="none"
              autoCorrect="off"
              enterKeyHint="done"
            />
          </FormField>
        </div>
      </div>
    </div>
  );
};
