import { Controller } from "react-hook-form";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

export function FormField({ control, name, label, description, labelAction, render, className }) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <Field data-invalid={fieldState.invalid} className={className}>
          {(label || labelAction) && (
            <div className="flex items-center">
              {label && <FieldLabel htmlFor={name}>{label}</FieldLabel>}
              {labelAction && <div className="ml-auto">{labelAction}</div>}
            </div>
          )}
          {render({ field, fieldState, id: name })}
          {description && <FieldDescription>{description}</FieldDescription>}
          {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
        </Field>
      )}
    />
  );
}

export function TextField({ control, name, label, description, labelAction, className, ...inputProps }) {
  return (
    <FormField
      control={control}
      name={name}
      label={label}
      description={description}
      labelAction={labelAction}
      className={className}
      render={({ field, fieldState, id }) => <Input id={id} aria-invalid={fieldState.invalid} {...inputProps} {...field} />}
    />
  );
}

export function TextAreaField({ rows = 3, ...props }) {
  return (
    <FormField
      {...props}
      render={({ field, fieldState, id }) => <Textarea id={id} rows={rows} aria-invalid={fieldState.invalid} {...field} />}
    />
  );
}
